import { createHash, timingSafeEqual } from "node:crypto";
import { avatarFor, avatarKey, type Avatar } from "@/shared/avatar";
import {
  EMPTY_ROOM_TTL_MS,
  HOST_AWAY_MS,
  HOST_UPDATE_GAP_MS,
  LOBBY_IDLE_TTL_MS,
  MAX_PLAYERS,
  MAX_SCREEN_REQUESTS,
  MAX_SCREENS,
  MIN_PLAYERS,
  ROOM_MAX_AGE_MS,
} from "@/shared/constants";
import { sameName } from "@/shared/name-skeleton";
import type { ErrorCode, GameAction, SettingsInput } from "@/shared/protocol";
import type {
  GameSettings,
  PlayerId,
  RoomCode,
  ScreenId,
  StartBlocker,
} from "@/shared/views";
import {
  applyAction,
  expireTurn,
  startGame,
  turnDeadline,
} from "../game/engine";
import type { Rng } from "../game/rng";
import { settingsBlockers } from "../game/setup";
import type { GameState, Phase } from "../game/state";

export interface PlayerRecord {
  id: PlayerId;
  name: string;
  tokenHash: string;
  joinedAt: number;
  ready: boolean;
  avatar: Avatar;
}

export type DepartedSeat = Pick<PlayerRecord, "id" | "name" | "avatar">;

export interface ScreenRecord {
  id: ScreenId;
  tokenHash: string;
  admittedAt: number;
}

export interface ScreenTicket {
  id: ScreenId;
  tokenHash: string;
  admitted: boolean;
}

export interface RoomState {
  code: RoomCode;
  hostId: PlayerId;
  players: Array<PlayerRecord>;
  departed: Array<DepartedSeat>;
  settings: GameSettings;
  createdAt: number;
  emptySince: number | null;
  hostAwaySince: number | null;
  lastActivityAt: number;
  game: GameState | null;
  endedEarlyBy: PlayerId | null;
  screens: Array<ScreenRecord>;
}

export class RoomError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "RoomError";
  }
}

export interface RoomDeps {
  now: () => number;
  newId: () => string;
  newSecret: () => string;
  randomInt: (max: number) => number;
}

export interface Seated {
  state: RoomState;
  player: PlayerRecord;
  token: string;
}

function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

interface NewPlayer {
  player: PlayerRecord;
  token: string;
}

function copyAvatar(avatar: Avatar): Avatar {
  return {
    body: avatar.body,
    skin: avatar.skin,
    cloak: avatar.cloak,
    headwear: avatar.headwear,
    emblem: avatar.emblem,
  };
}

function newPlayer(
  code: RoomCode,
  name: string,
  avatar: Avatar | undefined,
  deps: RoomDeps,
): NewPlayer {
  const secret = deps.newSecret();
  const id = deps.newId();

  return {
    player: {
      id,
      name,
      tokenHash: hashSecret(secret),
      joinedAt: deps.now(),
      ready: false,
      avatar: avatar ? copyAvatar(avatar) : avatarFor(id),
    },
    token: `${code}.${secret}`,
  };
}

export function createRoom(
  code: RoomCode,
  hostName: string,
  avatar: Avatar | undefined,
  deps: RoomDeps,
): Seated {
  const { player, token } = newPlayer(code, hostName, avatar, deps);
  const now = deps.now();

  return {
    state: {
      code,
      hostId: player.id,
      players: [player],
      departed: [],
      settings: { optionalRoles: [], ladyOfTheLake: false, turnTimer: null },
      createdAt: now,
      emptySince: now,
      hostAwaySince: null,
      lastActivityAt: now,
      game: null,
      endedEarlyBy: null,
      screens: [],
    },
    player,
    token,
  };
}

export function joinRoom(
  state: RoomState,
  name: string,
  avatar: Avatar | undefined,
  deps: RoomDeps,
): Seated {
  if (state.game !== null) {
    throw new RoomError("ROOM_IN_PROGRESS", "That game has already started.");
  }

  if (state.players.length >= MAX_PLAYERS) {
    throw new RoomError("ROOM_FULL", "That room is full.");
  }

  if (state.players.some((p) => sameName(p.name, name))) {
    throw new RoomError("NAME_TAKEN", "Someone in the room has that name.");
  }

  const { player, token } = newPlayer(state.code, name, avatar, deps);

  return {
    state: { ...state, players: [...state.players, player] },
    player,
    token,
  };
}

export function setReady(
  state: RoomState,
  playerId: PlayerId,
  ready: boolean,
): RoomState {
  if (state.game !== null) {
    throw new RoomError("ROOM_IN_PROGRESS", "The game has already started.");
  }

  if (playerId === state.hostId) {
    throw new RoomError("NOT_ALLOWED", "The host starts the game instead.");
  }

  const seat = state.players.find((p) => p.id === playerId);

  if (!seat) {
    throw new RoomError("NOT_IN_ROOM", "You are not in this room.");
  }

  if (seat.ready === ready) {
    return state;
  }

  return {
    ...state,
    players: state.players.map((p) =>
      p.id === playerId ? { ...p, ready } : p,
    ),
  };
}

export function setAvatar(
  state: RoomState,
  playerId: PlayerId,
  avatar: Avatar,
): RoomState {
  if (state.game !== null) {
    throw new RoomError("ROOM_IN_PROGRESS", "The game has already started.");
  }

  const seat = state.players.find((p) => p.id === playerId);

  if (!seat) {
    throw new RoomError("NOT_IN_ROOM", "You are not in this room.");
  }

  if (avatarKey(seat.avatar) === avatarKey(avatar)) {
    return state;
  }

  return {
    ...state,
    players: state.players.map((p) =>
      p.id === playerId ? { ...p, avatar: copyAvatar(avatar) } : p,
    ),
  };
}

export function setSettings(
  state: RoomState,
  playerId: PlayerId,
  settings: SettingsInput,
): RoomState {
  if (state.game !== null) {
    throw new RoomError("ROOM_IN_PROGRESS", "The game has already started.");
  }

  if (playerId !== state.hostId) {
    throw new RoomError("NOT_HOST", "Only the host changes the settings.");
  }

  const before = new Set(state.settings.optionalRoles);
  const after = new Set(settings.optionalRoles);
  const turnTimer =
    settings.turnTimer === undefined
      ? state.settings.turnTimer
      : settings.turnTimer;
  const same =
    state.settings.ladyOfTheLake === settings.ladyOfTheLake &&
    state.settings.turnTimer === turnTimer &&
    before.size === after.size &&
    [...after].every((role) => before.has(role));

  if (same) {
    return state;
  }

  return {
    ...state,
    settings: {
      optionalRoles: [...after],
      ladyOfTheLake: settings.ladyOfTheLake,
      turnTimer,
    },
  };
}

function tokenMatcher(
  state: RoomState,
  token: string,
): (tokenHash: string) => boolean {
  const dot = token.indexOf(".");

  if (dot === -1 || token.slice(0, dot) !== state.code) {
    return () => false;
  }

  const hash = Buffer.from(hashSecret(token.slice(dot + 1)), "hex");

  return (tokenHash) => timingSafeEqual(Buffer.from(tokenHash, "hex"), hash);
}

export function findSeat(state: RoomState, token: string): PlayerRecord {
  const matches = tokenMatcher(state, token);
  const player = state.players.find((p) => matches(p.tokenHash));

  if (player) {
    return player;
  }

  throw new RoomError(
    "SESSION_INVALID",
    "That seat no longer exists. Join the room again.",
  );
}

export function upgradeRoom(stored: RoomState, now: number): RoomState {
  const saved: Partial<RoomState> = stored;
  let room = stored;

  if (saved.hostAwaySince === undefined) {
    room = { ...room, hostAwaySince: null };
  }

  if (saved.game === undefined) {
    room = { ...room, game: null };
  }

  if (saved.lastActivityAt === undefined) {
    room = { ...room, lastActivityAt: now };
  }

  if (saved.departed === undefined) {
    room = { ...room, departed: [] };
  }

  if (saved.endedEarlyBy === undefined) {
    room = { ...room, endedEarlyBy: null };
  }

  if (saved.screens === undefined) {
    room = { ...room, screens: [] };
  }

  const game: (Partial<GameState> & { settings?: GameSettings }) | null =
    room.game;

  if (room.game && game && game.lady === undefined) {
    room = {
      ...room,
      game: {
        ...room.game,
        settings: { ...room.game.settings, ladyOfTheLake: false },
        lady: null,
        ladyResults: {},
      },
    };
  }

  room = upgradeTurnTimer(room);

  if (room.game?.phase.name === "lady") {
    const phase = withDeadline(room.game.phase);

    room =
      phase === room.game.phase
        ? room
        : { ...room, game: { ...room.game, phase } };
  }

  const seats: Array<Partial<PlayerRecord>> = stored.players;

  if (seats.some((p) => p.avatar === undefined)) {
    room = {
      ...room,
      players: room.players.map((p) => {
        const seat: Partial<PlayerRecord> = p;

        return seat.avatar === undefined
          ? { ...p, avatar: avatarFor(p.id) }
          : p;
      }),
    };
  }

  return room;
}

function withDeadline(phase: Phase): Phase {
  if (Object.hasOwn(phase, "deadline")) {
    return phase;
  }

  switch (phase.name) {
    case "team_building":
    case "team_vote":
    case "quest":
    case "lady":
      return { ...phase, deadline: null };
    default:
      return phase;
  }
}

function upgradeTurnTimer(room: RoomState): RoomState {
  const settings: Partial<GameSettings> = room.settings;
  const upgraded =
    settings.turnTimer === undefined
      ? { ...room, settings: { ...room.settings, turnTimer: null } }
      : room;
  const game:
    (Partial<GameState> & { settings: Partial<GameSettings> }) | null =
    upgraded.game;

  if (!upgraded.game || !game || game.timeouts !== undefined) {
    return upgraded;
  }

  return {
    ...upgraded,
    game: {
      ...upgraded.game,
      settings: { ...upgraded.game.settings, turnTimer: null },
      phase: withDeadline(upgraded.game.phase),
      timeouts: [],
    },
  };
}

function gameInProgress(state: RoomState): boolean {
  return state.game !== null && state.game.phase.name !== "game_over";
}

function clocksHeld(state: RoomState, screenAttached: boolean): boolean {
  return screenAttached && gameInProgress(state);
}

export function withPresence(
  state: RoomState,
  connected: ReadonlySet<PlayerId>,
  now: number,
  screenAttached: boolean,
): RoomState {
  const held = clocksHeld(state, screenAttached);
  const emptySince =
    held || connected.size > 0 ? null : (state.emptySince ?? now);
  const hostAwaySince =
    held || connected.has(state.hostId) ? null : (state.hostAwaySince ?? now);
  const next =
    emptySince === state.emptySince && hostAwaySince === state.hostAwaySince
      ? state
      : { ...state, emptySince, hostAwaySince };

  if (hostAwaySince === null || now < hostAwaySince + HOST_AWAY_MS) {
    return next;
  }

  const to = pickConnectedHost(next.players, next.hostId, connected);

  return to === null ? next : handOver(next, to);
}

export function recordActivity(state: RoomState, now: number): RoomState {
  return state.lastActivityAt === now
    ? state
    : { ...state, lastActivityAt: now };
}

export type HostUpdate =
  { kind: "send" } | { kind: "later"; at: number } | { kind: "queued" };

export function hostUpdate(
  sentAt: number,
  dueAt: number | null,
  now: number,
): HostUpdate {
  if (dueAt !== null) {
    return { kind: "queued" };
  }

  if (now - sentAt >= HOST_UPDATE_GAP_MS) {
    return { kind: "send" };
  }

  return { kind: "later", at: sentAt + HOST_UPDATE_GAP_MS };
}

export function nextDue(
  state: RoomState,
  now: number,
  screenAttached: boolean,
): number | "expired" {
  const held = clocksHeld(state, screenAttached);
  const tooOldAt = state.createdAt + ROOM_MAX_AGE_MS;
  const idleAt =
    held || state.emptySince === null
      ? Infinity
      : state.emptySince + EMPTY_ROOM_TTL_MS;
  const lobbyIdleAt = gameInProgress(state)
    ? Infinity
    : state.lastActivityAt + LOBBY_IDLE_TTL_MS;
  const expiresAt = Math.min(tooOldAt, idleAt, lobbyIdleAt);

  if (now >= expiresAt) {
    return "expired";
  }

  const handOverAt =
    held || state.hostAwaySince === null
      ? Infinity
      : state.hostAwaySince + HOST_AWAY_MS;

  const turnEndsAt = state.game
    ? (turnDeadline(state.game) ?? Infinity)
    : Infinity;

  return Math.min(
    expiresAt,
    handOverAt > now ? handOverAt : Infinity,
    Math.max(turnEndsAt, now),
  );
}

export function expireRoomTurn(
  state: RoomState,
  now: number,
  rng: Rng,
): RoomState {
  if (!state.game) {
    return state;
  }

  const game = expireTurn(state.game, now, rng);

  return game === state.game ? state : { ...state, game };
}

export function pickNextHost(
  players: ReadonlyArray<PlayerRecord>,
  fromId: PlayerId,
  connected: ReadonlySet<PlayerId>,
): PlayerId | null {
  const from = players.findIndex((p) => p.id === fromId);

  if (from === -1) {
    throw new RoomError("NOT_IN_ROOM", "That player is not in the room.");
  }

  const others = [...players.slice(from + 1), ...players.slice(0, from)];

  return (others.find((p) => connected.has(p.id)) ?? others[0])?.id ?? null;
}

export function pickConnectedHost(
  players: ReadonlyArray<PlayerRecord>,
  fromId: PlayerId,
  connected: ReadonlySet<PlayerId>,
): PlayerId | null {
  const next = pickNextHost(players, fromId, connected);

  return next !== null && connected.has(next) ? next : null;
}

function handOver(state: RoomState, toId: PlayerId): RoomState {
  const fromId = state.hostId;

  return {
    ...state,
    hostId: toId,
    hostAwaySince: null,
    players: state.players.map((p) =>
      (p.id === fromId || p.id === toId) && p.ready
        ? { ...p, ready: false }
        : p,
    ),
  };
}

function requireLobby(state: RoomState): void {
  if (state.game !== null) {
    throw new RoomError("NOT_ALLOWED", "That is only possible in the lobby.");
  }
}

function requireSeat(state: RoomState, playerId: PlayerId): PlayerRecord {
  const player = state.players.find((p) => p.id === playerId);

  if (!player) {
    throw new RoomError("NOT_IN_ROOM", "That player is not in the room.");
  }

  return player;
}

export function kickSeat(
  state: RoomState,
  byId: PlayerId,
  targetId: PlayerId,
): RoomState {
  requireLobby(state);
  requireSeat(state, byId);

  if (byId !== state.hostId) {
    throw new RoomError("NOT_HOST", "Only the host can remove players.");
  }

  if (targetId === byId) {
    throw new RoomError("NOT_ALLOWED", "The host cannot remove themselves.");
  }

  requireSeat(state, targetId);

  return {
    ...state,
    players: state.players.filter((p) => p.id !== targetId),
  };
}

function withoutSeat(state: RoomState, leaver: PlayerRecord): RoomState {
  const { id, name, avatar } = leaver;

  return {
    ...state,
    players: state.players.filter((p) => p.id !== id),
    departed: state.game
      ? [...state.departed, { id, name, avatar }]
      : state.departed,
  };
}

export function leaveRoom(
  state: RoomState,
  playerId: PlayerId,
  connected: ReadonlySet<PlayerId>,
): RoomState | null {
  if (gameInProgress(state)) {
    throw new RoomError("NOT_ALLOWED", "You cannot leave during a game.");
  }

  const leaver = requireSeat(state, playerId);

  if (playerId !== state.hostId) {
    return withoutSeat(state, leaver);
  }

  const hostId = pickNextHost(state.players, playerId, connected);

  if (hostId === null) {
    return null;
  }

  return withoutSeat(handOver(state, hostId), leaver);
}

export function startBlockers(
  state: RoomState,
  connected: ReadonlySet<PlayerId>,
): Array<StartBlocker> {
  const blockers: Array<StartBlocker> = [];

  if (state.players.length < MIN_PLAYERS) {
    blockers.push({
      kind: "too_few_players",
      needed: MIN_PLAYERS - state.players.length,
    });
  }

  const away = state.players.filter((p) => !connected.has(p.id));

  if (away.length > 0) {
    blockers.push({ kind: "disconnected", playerIds: away.map((p) => p.id) });
  }

  const notReady = state.players.filter(
    (p) => p.id !== state.hostId && !p.ready,
  );

  if (notReady.length > 0) {
    blockers.push({ kind: "not_ready", playerIds: notReady.map((p) => p.id) });
  }

  blockers.push(...settingsBlockers(state.players.length, state.settings));

  return blockers;
}

export function startRoomGame(
  state: RoomState,
  byId: PlayerId,
  connected: ReadonlySet<PlayerId>,
  rng: Rng,
): RoomState {
  requireLobby(state);

  if (byId !== state.hostId) {
    throw new RoomError("NOT_HOST", "Only the host can start the game.");
  }

  if (startBlockers(state, connected).length > 0) {
    throw new RoomError("GAME_NOT_STARTABLE", "The game cannot start yet.");
  }

  const game = startGame(
    { playerIds: state.players.map((p) => p.id), settings: state.settings },
    rng,
  );

  return { ...state, game, endedEarlyBy: null };
}

export function applyRoomAction(
  state: RoomState,
  actorId: PlayerId,
  action: GameAction,
  now: number,
): RoomState {
  if (!state.game) {
    throw new RoomError("NOT_ALLOWED", "No game is being played.");
  }

  const result = applyAction(state.game, actorId, action, now);

  if (!result.ok) {
    throw new RoomError(result.error.code, result.error.message);
  }

  return { ...state, game: result.state };
}

function backToLobby(state: RoomState): RoomState {
  return {
    ...state,
    players: state.players.map((p) => ({ ...p, ready: false })),
    departed: [],
    game: null,
  };
}

export function resetRoom(state: RoomState, byId: PlayerId): RoomState {
  if (state.game?.phase.name !== "game_over") {
    throw new RoomError("NOT_ALLOWED", "Back to lobby is only at game over.");
  }

  if (byId !== state.hostId) {
    throw new RoomError("NOT_HOST", "Only the host can go back to the lobby.");
  }

  return backToLobby(state);
}

export function endRoomGame(state: RoomState, byId: PlayerId): RoomState {
  if (!gameInProgress(state)) {
    throw new RoomError("NOT_ALLOWED", "There is no game to end.");
  }

  if (byId !== state.hostId) {
    throw new RoomError("NOT_HOST", "Only the host can end the game.");
  }

  return { ...backToLobby(state), endedEarlyBy: byId };
}

const SCREENS_FULL = "This room has all the big screens it can take.";

const SCREEN_IDS: ReadonlyArray<ScreenId> = Array.from({ length: 90 }, (_, i) =>
  String(10 + i),
);

export interface OpenedScreen {
  ticket: ScreenTicket;
  token: string;
  replaced: ScreenId | null;
}

export function openScreen(
  state: RoomState,
  token: string | undefined,
  openOldestFirst: ReadonlyArray<ScreenTicket>,
  deps: RoomDeps,
): OpenedScreen {
  const matches = token === undefined ? null : tokenMatcher(state, token);
  const record = matches
    ? state.screens.find((s) => matches(s.tokenHash))
    : undefined;

  if (record && token !== undefined) {
    return {
      ticket: { id: record.id, tokenHash: record.tokenHash, admitted: true },
      token,
      replaced: null,
    };
  }

  const waiting = openOldestFirst.filter((s) => !s.admitted);
  const replaced =
    waiting.length >= MAX_SCREEN_REQUESTS ? (waiting[0]?.id ?? null) : null;
  const taken = new Set([
    ...state.screens.map((s) => s.id),
    ...openOldestFirst.map((s) => s.id),
  ]);
  const free = SCREEN_IDS.filter((id) => !taken.has(id));
  const id = free[deps.randomInt(free.length)];

  if (id === undefined) {
    throw new RoomError("SCREENS_FULL", SCREENS_FULL);
  }

  const secret = deps.newSecret();

  return {
    ticket: { id, tokenHash: hashSecret(secret), admitted: false },
    token: `${state.code}.${secret}`,
    replaced,
  };
}

function requireHost(state: RoomState, byId: PlayerId, what: string): void {
  requireSeat(state, byId);

  if (byId !== state.hostId) {
    throw new RoomError("NOT_HOST", `Only the host ${what}.`);
  }
}

function withoutOldestClosed(
  screens: ReadonlyArray<ScreenRecord>,
  open: ReadonlyArray<ScreenTicket>,
): Array<ScreenRecord> {
  const live = new Set(open.flatMap((s) => (s.admitted ? [s.id] : [])));
  const oldest = screens
    .filter((s) => !live.has(s.id))
    .toSorted((a, b) => a.admittedAt - b.admittedAt)[0];

  if (!oldest) {
    throw new RoomError("SCREENS_FULL", SCREENS_FULL);
  }

  return screens.filter((s) => s !== oldest);
}

const SCREEN_GONE = "That big screen is no longer waiting.";

export function admitScreen(
  state: RoomState,
  byId: PlayerId,
  screenId: ScreenId,
  open: ReadonlyArray<ScreenTicket>,
  now: number,
): RoomState {
  requireHost(state, byId, "lets a big screen in");

  if (state.screens.some((s) => s.id === screenId)) {
    return state;
  }

  const waiting = open.find((s) => s.id === screenId && !s.admitted);

  if (!waiting) {
    throw new RoomError("NOT_ALLOWED", SCREEN_GONE);
  }

  const kept =
    state.screens.length < MAX_SCREENS
      ? state.screens
      : withoutOldestClosed(state.screens, open);

  return {
    ...state,
    screens: [
      ...kept,
      { id: waiting.id, tokenHash: waiting.tokenHash, admittedAt: now },
    ],
  };
}

export function refuseScreen(
  state: RoomState,
  byId: PlayerId,
  screenId: ScreenId,
  open: ReadonlyArray<ScreenTicket>,
): RoomState {
  requireHost(state, byId, "turns a big screen away");

  if (state.screens.some((s) => s.id === screenId)) {
    return {
      ...state,
      screens: state.screens.filter((s) => s.id !== screenId),
    };
  }

  if (!open.some((s) => s.id === screenId)) {
    throw new RoomError("NOT_ALLOWED", SCREEN_GONE);
  }

  return state;
}
