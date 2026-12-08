import { useState, useSyncExternalStore } from "react";
import type { StoreApi } from "zustand/vanilla";
import { createDevStore } from "@/client/dev-store";
import { play } from "@/client/sound";
import { avatarFor } from "@/shared/avatar";
import { MAX_PLAYERS, MIN_PLAYERS } from "@/shared/constants";
import type { OptionalRole } from "@/shared/roles";
import { tooManyEvilRoles } from "@/shared/settings";
import type { LobbyView, StartBlocker } from "@/shared/views";
import { lobbyView } from "./mock";

interface MockLobby {
  view: LobbyView;
  toggleReady: () => void;
  toggleRole: (role: OptionalRole) => void;
  toggleLady: () => void;
  simulateEveryoneReady: () => void;
  addGuest: () => void;
  removeGuest: () => void;
  arriveNext: () => void;
  toArrive: number;
  canStart: boolean;
}

interface MockLobbyOptions {
  via?: "create" | "join";
  name?: string;
  code?: string;
}

function blockersFor(view: LobbyView): Array<StartBlocker> {
  const blockers: Array<StartBlocker> = [];

  if (view.players.length < MIN_PLAYERS) {
    blockers.push({
      kind: "too_few_players",
      needed: MIN_PLAYERS - view.players.length,
    });
  }

  const away = view.players.filter((p) => !p.connected).map((p) => p.id);
  const waiting = view.players
    .filter((p) => !p.isHost && !p.ready)
    .map((p) => p.id);

  if (away.length > 0) {
    blockers.push({ kind: "disconnected", playerIds: away });
  }

  if (waiting.length > 0) {
    blockers.push({ kind: "not_ready", playerIds: waiting });
  }

  const evil = tooManyEvilRoles(view.players.length, view.settings);

  if (evil) {
    blockers.push(evil);
  }

  return blockers;
}

const GUESTS = ["Elowen", "Maximilliana", "Rowan", "Tamsin"] as const;

function withBlockers(view: LobbyView): LobbyView {
  return { ...view, startBlockers: blockersFor(view) };
}

function missing(current: LobbyView): LobbyView["players"] {
  return lobbyView.players.filter(
    (usual) => !current.players.some((p) => p.id === usual.id),
  );
}

export function openingView({ via, name, code }: MockLobbyOptions): LobbyView {
  const youId = lobbyView.you.id;
  const named = lobbyView.players.map((p) =>
    p.id === youId && name ? { ...p, name } : p,
  );

  if (via === "create") {
    return withBlockers({
      ...lobbyView,
      players: named.filter((p) => p.id === youId),
    });
  }

  if (via === "join") {
    const others = named
      .filter((p) => p.id !== youId)
      .map((p, index) =>
        index === 0 ? { ...p, isHost: true, ready: false } : p,
      );
    const you = named.find((p) => p.id === youId);

    if (!you) {
      return lobbyView;
    }

    return withBlockers({
      ...lobbyView,
      code: code ?? lobbyView.code,
      players: [...others, { ...you, isHost: false, ready: false }],
      you: { id: youId, isHost: false },
    });
  }

  return withBlockers({ ...lobbyView, players: named });
}

function withPlayers(
  current: LobbyView,
  players: LobbyView["players"],
): LobbyView {
  return withBlockers({ ...current, players });
}

function canStartIn(view: LobbyView): boolean {
  return view.startBlockers.length === 0;
}

type MockLobbyActions = Omit<MockLobby, "view" | "toArrive" | "canStart">;

interface MockLobbyInstance {
  store: StoreApi<LobbyView>;
  actions: MockLobbyActions;
}

function createMockLobby(options: MockLobbyOptions): MockLobbyInstance {
  const store = createDevStore<LobbyView>("mock-lobby", () =>
    openingView(options),
  );

  store.subscribe((next, prev) => {
    if (canStartIn(next) && !canStartIn(prev)) {
      play("all-ready");
    }
  });

  const update = (change: (current: LobbyView) => LobbyView) =>
    store.setState(change, true);

  return {
    store,
    actions: {
      arriveNext: () =>
        update((current) => {
          const next = missing(current)[0];

          if (!next || current.players.length >= MAX_PLAYERS) {
            return current;
          }

          return withBlockers({
            ...current,
            players: [...current.players, next],
          });
        }),
      toggleReady: () =>
        update((current) =>
          current.you.isHost
            ? current
            : withPlayers(
                current,
                current.players.map((p) =>
                  p.id === current.you.id ? { ...p, ready: !p.ready } : p,
                ),
              ),
        ),
      toggleRole: (role) =>
        update((current) => {
          const on = current.settings.optionalRoles.includes(role);

          return withBlockers({
            ...current,
            settings: {
              ...current.settings,
              optionalRoles: on
                ? current.settings.optionalRoles.filter((r) => r !== role)
                : [...current.settings.optionalRoles, role],
            },
          });
        }),
      toggleLady: () =>
        update((current) => ({
          ...current,
          settings: {
            ...current.settings,
            ladyOfTheLake: !current.settings.ladyOfTheLake,
          },
        })),
      simulateEveryoneReady: () =>
        update((current) =>
          withPlayers(
            current,
            current.players.map((p) => ({
              ...p,
              ready: !p.isHost,
              connected: true,
            })),
          ),
        ),
      addGuest: () =>
        update((current) => {
          if (current.players.length >= MAX_PLAYERS) {
            return current;
          }

          const name = GUESTS.find(
            (n) => !current.players.some((p) => p.name === n),
          );

          if (!name) {
            return current;
          }

          const id = `p-guest-${name.toLowerCase()}`;

          return withPlayers(current, [
            ...current.players,
            {
              id,
              name,
              isHost: false,
              connected: true,
              ready: false,
              avatar: avatarFor(id),
            },
          ]);
        }),
      removeGuest: () =>
        update((current) => {
          const last = [...current.players]
            .reverse()
            .find((p) => p.id.startsWith("p-guest-"));

          if (!last) {
            return current;
          }

          return withPlayers(
            current,
            current.players.filter((p) => p.id !== last.id),
          );
        }),
    },
  };
}

export function useMockLobby(options: MockLobbyOptions = {}): MockLobby {
  const [{ store, actions }] = useState(() => createMockLobby(options));
  const view = useSyncExternalStore(
    store.subscribe,
    store.getState,
    store.getInitialState,
  );

  return {
    ...actions,
    view,
    toArrive: missing(view).length,
    canStart: canStartIn(view),
  };
}
