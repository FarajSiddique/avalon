import { describe, expect, it } from "vitest";
import { avatarFor, type Avatar } from "@/shared/avatar";
import { MAX_PLAYERS, MIN_PLAYERS } from "@/shared/constants";
import { ROLES, type Role } from "@/shared/roles";
import type { GameSettings, GameView, PlayerId } from "@/shared/views";
import { applyAction, expireTurn, startGame } from "../game/engine";
import { knowledgeFor } from "../game/knowledge";
import { legalMove, randomSettings } from "../game/random-play";
import { seededRng } from "../game/rng";
import type { GameState, Phase } from "../game/state";
import {
  projectView,
  projectWatchView,
  type LiveScreens,
} from "./project-view";
import {
  createRoom,
  endRoomGame,
  joinRoom,
  leaveRoom,
  setAvatar,
  setReady,
  setSettings,
  type RoomDeps,
  type RoomState,
} from "./state";

const NOW = 1000;
let n = 0;
const deps: RoomDeps = {
  now: () => NOW,
  newId: () => `p${(n += 1)}`,
  newSecret: () => `secret-${n + 1}`,
  randomInt: () => 0,
};
const NO_SCREENS: LiveScreens = { bigScreen: false, screenRequests: [] };

describe("projectView (lobby)", () => {
  it("gives every viewer every seat's look, as a copy", () => {
    const look: Avatar = {
      body: "male",
      skin: "starborn",
      cloak: "moss",
      headwear: "helm",
      emblem: "key",
    };
    const host = createRoom("BCDF", "Wren", undefined, deps);
    const guest = joinRoom(host.state, "Ansel", look, deps);
    const state = setAvatar(guest.state, host.player.id, {
      ...look,
      cloak: "plum",
    });
    const connected = new Set([host.player.id, guest.player.id]);

    for (const viewer of [host.player.id, guest.player.id]) {
      const view = projectView(state, viewer, connected, NOW, NO_SCREENS);

      expect(view.players.map((p) => p.avatar)).toEqual([
        { ...look, cloak: "plum" },
        look,
      ]);
      expect(view.players[1]?.avatar).not.toBe(state.players[1]?.avatar);
    }
  });

  it("tells each viewer who they are and never includes seat secrets", () => {
    const host = createRoom("BCDF", "Wren", undefined, deps);
    const guest = joinRoom(host.state, "Ansel", undefined, deps);
    const connected = new Set([host.player.id]);

    const hostView = projectView(
      guest.state,
      host.player.id,
      connected,
      NOW,
      NO_SCREENS,
    );
    const guestView = projectView(
      guest.state,
      guest.player.id,
      connected,
      NOW,
      NO_SCREENS,
    );

    expect(hostView.you).toEqual({
      id: host.player.id,
      isHost: true,
      screenRequests: [],
    });
    expect(guestView.you).toEqual({
      id: guest.player.id,
      isHost: false,
      screenRequests: [],
    });
    expect(hostView.players).toEqual([
      {
        id: host.player.id,
        name: "Wren",
        isHost: true,
        connected: true,
        ready: false,
        avatar: avatarFor(host.player.id),
      },
      {
        id: guest.player.id,
        name: "Ansel",
        isHost: false,
        connected: false,
        ready: false,
        avatar: avatarFor(guest.player.id),
      },
    ]);

    const wire = JSON.stringify([hostView, guestView]);

    for (const token of [host.token, guest.token]) {
      expect(wire).not.toContain(token.slice(token.indexOf(".") + 1));
    }

    expect(wire).not.toContain("tokenHash");
    expect(wire).not.toContain(guest.player.tokenHash);
  });

  it("lists why the game cannot start yet", () => {
    const host = createRoom("BCDF", "Wren", undefined, deps);

    const view = projectView(
      host.state,
      host.player.id,
      new Set([host.player.id]),
      NOW,
      NO_SCREENS,
    );

    expect(view.stage).toBe("lobby");

    if (view.stage !== "lobby") {
      return;
    }

    expect(view.startBlockers).toEqual([
      { kind: "too_few_players", needed: 4 },
    ]);
  });

  it("waits on every seat but the host to ready up", () => {
    const host = createRoom("BCDF", "Wren", undefined, deps);
    let state = host.state;
    const guests = ["Ansel", "Mira", "Tobias", "Isolde"].map((name) => {
      const seated = joinRoom(state, name, undefined, deps);

      state = seated.state;

      return seated.player.id;
    });
    const everyone = new Set([host.player.id, ...guests]);

    const blockers = () => {
      const view = projectView(
        state,
        host.player.id,
        everyone,
        NOW,
        NO_SCREENS,
      );

      return view.stage === "lobby" ? view.startBlockers : [];
    };

    expect(blockers()).toEqual([{ kind: "not_ready", playerIds: guests }]);

    for (const id of guests) {
      state = setReady(state, id, true);
    }

    expect(state.players[0]?.ready).toBe(false);
    expect(blockers()).toEqual([]);

    const view = projectView(
      state,
      host.player.id,
      new Set(guests),
      NOW,
      NO_SCREENS,
    );

    expect(view.stage === "lobby" && view.startBlockers).toEqual([
      { kind: "disconnected", playerIds: [host.player.id] },
    ]);
  });

  it("blocks too many Evil roles for the seats there are now", () => {
    const host = createRoom("BCDF", "Wren", undefined, deps);
    let state = setSettings(host.state, host.player.id, {
      optionalRoles: ["morgana", "mordred", "oberon"],
      ladyOfTheLake: true,
      turnTimer: null,
    });

    const blockers = () => {
      const everyone = new Set(state.players.map((p) => p.id));
      const view = projectView(
        state,
        host.player.id,
        everyone,
        NOW,
        NO_SCREENS,
      );

      return view.stage === "lobby" ? view.startBlockers : [];
    };

    expect(blockers()).toEqual([{ kind: "too_few_players", needed: 4 }]);

    for (const name of ["Ansel", "Mira", "Tobias", "Isolde"]) {
      const seated = joinRoom(state, name, undefined, deps);

      state = setReady(seated.state, seated.player.id, true);
    }

    expect(blockers()).toEqual([{ kind: "too_many_evil_roles", allowed: 2 }]);

    state = setSettings(state, host.player.id, {
      optionalRoles: ["morgana"],
      ladyOfTheLake: true,
      turnTimer: null,
    });

    expect(blockers()).toEqual([]);
  });
});

interface Table {
  state: RoomState;
  ids: Array<PlayerId>;
}

function room(count: number): Table {
  let state = createRoom("BCDF", "Seat0", undefined, deps).state;

  for (let i = 1; i < count; i += 1) {
    state = joinRoom(state, `Seat${i}`, undefined, deps).state;
  }

  return { state, ids: state.players.map((p) => p.id) };
}

function inGame(
  roles: Array<Role>,
  setup: (ids: Array<PlayerId>) => { phase: Phase } & Partial<GameState>,
): Table {
  const { state, ids } = room(roles.length);
  const game: GameState = {
    playerIds: ids,
    roles: Object.fromEntries(ids.map((id, i) => [id, roles[i] ?? "servant"])),
    settings: { optionalRoles: [], ladyOfTheLake: false, turnTimer: null },
    questIndex: 0,
    leaderIndex: 0,
    rejections: 0,
    quests: [],
    proposals: [],
    lady: null,
    ladyResults: {},
    timeouts: [],
    ...setup(ids),
  };

  return { state: { ...state, game }, ids };
}

function gameViewOf(state: RoomState, viewer: PlayerId): GameView {
  const view = projectView(
    state,
    viewer,
    new Set(state.players.map((p) => p.id)),
    NOW,
    NO_SCREENS,
  );

  if (view.stage !== "game") {
    throw new Error("expected a game view");
  }

  return view;
}

const BASIC: Array<Role> = [
  "merlin",
  "servant",
  "servant",
  "assassin",
  "minion",
];

function at<T>(ids: Array<T>, i: number): T {
  const id = ids[i];

  if (id === undefined) {
    throw new Error(`no seat ${i}`);
  }

  return id;
}

describe("projectView (game)", () => {
  it("gives each viewer their own role and knowledge, and public seats", () => {
    const { state, ids } = inGame(BASIC, (seats) => ({
      phase: { name: "role_reveal", confirmedIds: [at(seats, 0)] },
    }));
    const merlin = gameViewOf(state, at(ids, 0));
    const servant = gameViewOf(state, at(ids, 1));

    expect(merlin.you).toEqual({
      id: at(ids, 0),
      isHost: true,
      screenRequests: [],
      role: "merlin",
      alignment: "good",
      knowledge: { kind: "merlin", evilIds: [at(ids, 3), at(ids, 4)] },
      ladyResults: [],
    });
    expect(servant.you).toMatchObject({
      role: "servant",
      knowledge: { kind: "none" },
    });
    expect(servant.players.map((p) => [p.id, p.ready])).toEqual(
      ids.map((id) => [id, true]),
    );
    expect(servant).toMatchObject({
      stage: "game",
      code: "BCDF",
      questIndex: 0,
      leaderId: at(ids, 0),
      rejections: 0,
      score: { good: 0, evil: 0 },
      proposals: [],
      ladyHolderId: null,
    });
    expect(servant.quests.map((q) => [q.teamSize, q.status])).toEqual([
      [2, "current"],
      [3, "upcoming"],
      [2, "upcoming"],
      [3, "upcoming"],
      [3, "upcoming"],
    ]);
  });

  it("tells each viewer whether they have confirmed their role", () => {
    const { state, ids } = room(5);
    const game = startGame(
      { playerIds: ids, settings: state.settings },
      seededRng(1),
    );
    const step = applyAction(game, at(ids, 2), { type: "confirm_role" }, NOW);

    if (!step.ok) {
      throw new Error("refused");
    }

    const withGame = { ...state, game: step.state };

    expect(gameViewOf(withGame, at(ids, 2)).phase).toEqual({
      name: "role_reveal",
      confirmedIds: [at(ids, 2)],
      youConfirmed: true,
    });
    expect(gameViewOf(withGame, at(ids, 0)).phase).toMatchObject({
      youConfirmed: false,
    });
  });

  it("shows who has voted and only the viewer's own vote", () => {
    const { state, ids } = inGame(BASIC, () => ({
      phase: { name: "role_reveal", confirmedIds: [] },
    }));
    const game = state.game;

    if (!game) {
      throw new Error("no game");
    }

    const voting = {
      ...state,
      game: {
        ...game,
        phase: {
          name: "team_vote",
          deadline: null,
          teamIds: [at(ids, 0), at(ids, 3)],
          votes: { [at(ids, 4)]: "approve", [at(ids, 1)]: "reject" },
        },
      },
    } satisfies RoomState;

    expect(gameViewOf(voting, at(ids, 1)).phase).toEqual({
      name: "team_vote",
      teamIds: [at(ids, 0), at(ids, 3)],
      votedIds: [at(ids, 1), at(ids, 4)],
      yourVote: "reject",
    });
    expect(gameViewOf(voting, at(ids, 2)).phase).toMatchObject({
      yourVote: null,
    });
  });

  it("shows who has played and only the viewer's own card", () => {
    const { state, ids } = inGame(BASIC, () => ({
      phase: { name: "role_reveal", confirmedIds: [] },
    }));
    const game = state.game;

    if (!game) {
      throw new Error("no game");
    }

    const questing = {
      ...state,
      game: {
        ...game,
        phase: {
          name: "quest",
          deadline: null,
          teamIds: [at(ids, 0), at(ids, 3)],
          cards: { [at(ids, 3)]: "fail" },
        },
      },
    } satisfies RoomState;

    expect(gameViewOf(questing, at(ids, 3)).phase).toEqual({
      name: "quest",
      teamIds: [at(ids, 0), at(ids, 3)],
      playedCount: 1,
      playedIds: [at(ids, 3)],
      onTeam: true,
      yourCard: "fail",
    });
    expect(gameViewOf(questing, at(ids, 0)).phase).toMatchObject({
      onTeam: true,
      yourCard: null,
    });
    expect(gameViewOf(questing, at(ids, 1)).phase).toMatchObject({
      onTeam: false,
      yourCard: null,
    });
  });

  it("shows finished quests with their team and Fail count, and the score", () => {
    const { state, ids } = inGame(BASIC, (seats) => ({
      phase: { name: "team_building", deadline: null, draftIds: [] },
      questIndex: 2,
      quests: [
        { team: seats.slice(0, 2), failCount: 0, outcome: "success" },
        { team: seats.slice(2, 5), failCount: 1, outcome: "fail" },
      ],
    }));
    const view = gameViewOf(state, at(ids, 1));

    expect(view.quests.slice(0, 3)).toEqual([
      {
        teamSize: 2,
        failsRequired: 1,
        status: "success",
        team: ids.slice(0, 2),
        failCount: 0,
      },
      {
        teamSize: 3,
        failsRequired: 1,
        status: "fail",
        team: ids.slice(2, 5),
        failCount: 1,
      },
      { teamSize: 2, failsRequired: 1, status: "current" },
    ]);
    expect(view.score).toEqual({ good: 1, evil: 1 });
    expect(view.phase).toEqual({
      name: "team_building",
      teamSize: 2,
      draftIds: [],
    });
  });

  it.each<[string, Array<Role>, Array<number>]>([
    ["a Minion", BASIC, [0, 1, 2]],
    [
      "Oberon",
      ["merlin", "servant", "oberon", "assassin", "servant"],
      [0, 1, 2, 4],
    ],
  ])(
    "offers the Assassin every seat but known allies, with %s",
    (_, roles, candidates) => {
      const { state, ids } = inGame(roles, () => ({
        phase: { name: "assassination" },
      }));

      expect(gameViewOf(state, at(ids, 3)).phase).toEqual({
        name: "assassination",
        assassinId: at(ids, 3),
        candidateIds: candidates.map((i) => at(ids, i)),
      });

      for (const id of ids.filter((_, i) => i !== 3)) {
        expect(gameViewOf(state, id).phase).toEqual({ name: "assassination" });
      }
    },
  );

  it("shows the Lady's holder, who examined whom, and each holder only their own answer", () => {
    const { state, ids } = inGame(BASIC, (seats) => ({
      phase: { name: "lady", deadline: null },
      settings: { optionalRoles: [], ladyOfTheLake: true, turnTimer: null },
      lady: {
        holderId: at(seats, 3),
        pastHolderIds: [at(seats, 4), at(seats, 0)],
      },
      ladyResults: {
        [at(seats, 4)]: [{ playerId: at(seats, 0), alignment: "good" }],
        [at(seats, 0)]: [{ playerId: at(seats, 3), alignment: "evil" }],
      },
    }));

    for (const [i, id] of ids.entries()) {
      const view = gameViewOf(state, id);

      expect(view.ladyHolderId).toBe(at(ids, 3));
      expect(view.ladyLog).toEqual([
        { holderId: at(ids, 4), targetId: at(ids, 0) },
        { holderId: at(ids, 0), targetId: at(ids, 3) },
      ]);
      expect(view.phase).toEqual({
        name: "lady",
        holderId: at(ids, 3),
        eligibleIds: [at(ids, 1), at(ids, 2)],
      });
      expect(view.you.ladyResults).toEqual(
        i === 4
          ? [{ playerId: at(ids, 0), alignment: "good" }]
          : i === 0
            ? [{ playerId: at(ids, 3), alignment: "evil" }]
            : [],
      );
    }
  });

  it("has no Lady at all with the rule off", () => {
    const { state, ids } = inGame(BASIC, () => ({
      phase: { name: "team_building", deadline: null, draftIds: [] },
    }));
    const view = gameViewOf(state, at(ids, 0));

    expect(view.ladyHolderId).toBeNull();
    expect(view.ladyLog).toEqual([]);
    expect(view.you.ladyResults).toEqual([]);
  });

  it("reveals every role at game over, and only then", () => {
    const { state, ids } = inGame(BASIC, () => ({
      phase: {
        name: "game_over",
        winner: "evil",
        reason: "five_rejections",
        assassinTargetId: null,
      },
    }));

    expect(gameViewOf(state, at(ids, 1)).phase).toEqual({
      name: "game_over",
      winner: "evil",
      reason: "five_rejections",
      roles: Object.fromEntries(ids.map((id, i) => [id, BASIC[i]])),
      assassinTargetId: null,
    });
  });

  it.each([0, 2])(
    "keeps seat %i on everyone else's end screen after it leaves, shown as away (issue 268)",
    (leaving) => {
      const { state, ids } = inGame(BASIC, () => ({
        phase: {
          name: "game_over",
          winner: "evil",
          reason: "five_rejections",
          assassinTargetId: null,
        },
      }));
      const everyone = new Set(ids);
      const leaver = at(ids, leaving);
      const left = leaveRoom(state, leaver, everyone);

      if (!left) {
        throw new Error("the room ended");
      }

      const before = gameViewOf(state, at(ids, 1));
      const after = projectView(left, at(ids, 1), everyone, NOW, NO_SCREENS);
      const hostId = leaving === 0 ? at(ids, 1) : at(ids, 0);
      const expected = before.players.map((p) => ({
        ...p,
        isHost: p.id === hostId,
        connected: p.id !== leaver,
      }));

      expect(after).toEqual({
        ...before,
        players: expected,
        you: { ...before.you, isHost: at(ids, 1) === hostId },
      });
      expect(projectWatchView(left, everyone, NOW).players).toEqual(expected);
      expect(JSON.stringify(after)).not.toContain("tokenHash");
    },
  );

  it("refuses to build a view for someone with no seat in the game", () => {
    const { state } = inGame(BASIC, () => ({
      phase: { name: "role_reveal", confirmedIds: [] },
    }));

    expect(() =>
      projectView(state, "stranger", new Set(), NOW, NO_SCREENS),
    ).toThrow();
  });
});

const ROLE_NAMES = new Set<string>(Object.keys(ROLES));
const VOTES = new Set(["approve", "reject"]);
const CARDS = new Set(["success", "fail"]);
const ALIGNMENTS = new Set(["good", "evil"]);

function strings(value: unknown, path = ""): Array<[string, string]> {
  if (typeof value === "string") {
    return [[path, value]];
  }

  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) =>
      strings(child, path ? `${path}.${key}` : key),
    );
  }

  return [];
}

function leaks(
  json: string,
  game: GameState,
  viewerId: PlayerId,
): Array<string> {
  const found: Array<string> = [];
  const own = game.roles[viewerId];
  const over = game.phase.name === "game_over";
  const parsed: unknown = JSON.parse(json);
  const all = strings(parsed);

  for (const [path, value] of all) {
    if (
      ALIGNMENTS.has(value) &&
      !(path === "you.alignment" && own && value === ROLES[own].alignment) &&
      path !== "you.knowledge.kind" &&
      !(path === "phase.winner" && over) &&
      !/^you\.ladyResults\.\d+\.alignment$/.test(path)
    ) {
      found.push(`alignment "${value}" at ${path}`);
    }

    const publicRoleField =
      /^settings\.optionalRoles\.\d$/.test(path) ||
      ((path === "you.role" || path === "you.knowledge.kind") && value === own);

    if (ROLE_NAMES.has(value) && !over && !publicRoleField) {
      found.push(`role "${value}" at ${path}`);
    }

    if (
      VOTES.has(value) &&
      !path.startsWith("proposals.") &&
      path !== "phase.yourVote"
    ) {
      found.push(`vote "${value}" at ${path}`);
    }

    if (
      CARDS.has(value) &&
      !/^quests\.\d\.status$/.test(path) &&
      path !== "phase.yourCard"
    ) {
      found.push(`card "${value}" at ${path}`);
    }
  }

  const sentResults = all.filter(([path]) =>
    path.startsWith("you.ladyResults."),
  );
  const ownResults = strings(
    game.ladyResults[viewerId] ?? [],
    "you.ladyResults",
  );

  if (JSON.stringify(sentResults) !== JSON.stringify(ownResults)) {
    found.push("you.ladyResults is not the viewer's own Lady results");
  }

  const field = (path: string) => all.find(([p]) => p === path)?.[1] ?? null;
  const { phase } = game;

  if (
    phase.name === "team_vote" &&
    field("phase.yourVote") !== (phase.votes[viewerId] ?? null)
  ) {
    found.push("phase.yourVote is not the viewer's own vote");
  }

  if (
    phase.name === "quest" &&
    field("phase.yourCard") !== (phase.cards[viewerId] ?? null)
  ) {
    found.push("phase.yourCard is not the viewer's own card");
  }

  return found;
}

describe("leak test", () => {
  it("catches a planted leak of each kind", () => {
    const { state, ids } = inGame(BASIC, (seats) => ({
      phase: {
        name: "team_vote",
        deadline: null,
        teamIds: seats.slice(0, 2),
        votes: { [at(seats, 0)]: "approve" },
      },
    }));
    const game = state.game;

    if (!game) {
      throw new Error("no game");
    }

    const viewer = at(ids, 1);
    const view = gameViewOf(state, viewer);

    expect(leaks(JSON.stringify(view), game, viewer)).toEqual([]);
    expect(
      leaks(
        JSON.stringify({
          ...view,
          players: [{ ...view.players[0], role: "merlin" }],
        }),
        game,
        viewer,
      ),
    ).toHaveLength(1);
    expect(
      leaks(
        JSON.stringify({
          ...view,
          phase: { ...view.phase, votes: { [at(ids, 0)]: "approve" } },
        }),
        game,
        viewer,
      ),
    ).toHaveLength(1);
    expect(
      leaks(
        JSON.stringify({
          ...view,
          phase: { ...view.phase, yourVote: "approve" },
        }),
        game,
        viewer,
      ),
    ).toHaveLength(1);
    expect(
      leaks(
        JSON.stringify({ ...view, extra: { [at(ids, 3)]: "fail" } }),
        game,
        viewer,
      ),
    ).toHaveLength(1);
    const result = { playerId: at(ids, 3), alignment: "evil" };

    expect(
      leaks(
        JSON.stringify({
          ...view,
          you: { ...view.you, ladyResults: [result] },
        }),
        game,
        viewer,
      ),
    ).toHaveLength(1);
    expect(
      leaks(
        JSON.stringify({
          ...view,
          ladyLog: [{ ...result, holderId: at(ids, 0) }],
        }),
        game,
        viewer,
      ),
    ).toHaveLength(1);
  });

  const GAMES = 50;
  const TIMEOUT_MS = 30_000;

  for (let count = MIN_PLAYERS; count <= MAX_PLAYERS; count += 1) {
    it(
      `${GAMES} seeded ${count}-player games leak nothing to any viewer at any step`,
      () => {
        const { state, ids } = room(count);
        const connected = new Set(ids);
        let views = 0;
        let assassinated = 0;
        let ladyResultsSent = 0;

        for (let seed = 0; seed < GAMES; seed += 1) {
          const rng = seededRng(count * 1000 + seed);
          let game = startGame(
            {
              playerIds: ids,
              settings: randomSettings(count, rng, seed % 2 === 1),
            },
            rng,
          );

          for (;;) {
            for (const viewer of ids) {
              const view = projectView(
                { ...state, game },
                viewer,
                connected,
                NOW,
                NO_SCREENS,
              );

              views += 1;
              ladyResultsSent +=
                view.stage === "game" ? view.you.ladyResults.length : 0;
              expect(leaks(JSON.stringify(view), game, viewer)).toEqual([]);

              const shown =
                view.stage === "game" && view.phase.name === "game_over"
                  ? view.phase.roles
                  : null;

              expect(shown).toEqual(
                game.phase.name === "game_over" ? game.roles : null,
              );
            }

            if (game.phase.name === "game_over") {
              assassinated += game.phase.assassinTargetId === null ? 0 : 1;
              break;
            }

            const { actor, action } = legalMove(game, rng);
            const next = applyAction(game, actor, action, NOW);

            if (!next.ok) {
              throw new Error(next.error.message);
            }

            game = next.state;
          }
        }

        expect(views).toBeGreaterThan(GAMES * count * 10);
        expect(assassinated).toBeGreaterThan(0);
        expect(ladyResultsSent).toBeGreaterThan(0);
      },
      TIMEOUT_MS,
    );
  }
});

function flipOthersResults(game: GameState, viewer: PlayerId): GameState {
  return {
    ...game,
    ladyResults: Object.fromEntries(
      Object.entries(game.ladyResults).map(([holder, results]) => [
        holder,
        holder === viewer
          ? results
          : results.map((r) => ({
              ...r,
              alignment: r.alignment === "good" ? "evil" : "good",
            })),
      ]),
    ),
  };
}

function swapRoles(game: GameState, a: PlayerId, b: PlayerId): GameState {
  const roleA = game.roles[a];
  const roleB = game.roles[b];

  if (!roleA || !roleB) {
    throw new Error("no such seat");
  }

  return { ...game, roles: { ...game.roles, [a]: roleB, [b]: roleA } };
}

describe("a view depends only on what its viewer knows", () => {
  const GAMES = 15;

  for (let count = MIN_PLAYERS; count <= MAX_PLAYERS; count += 1) {
    it(`${count} players: swapping roles the viewer cannot tell apart changes nothing`, () => {
      const { state, ids } = room(count);
      const connected = new Set(ids);
      const bytes = (game: GameState, viewer: PlayerId) =>
        JSON.stringify(
          projectView({ ...state, game }, viewer, connected, NOW, NO_SCREENS),
        );
      let compared = 0;
      let assassinations = 0;
      let flipped = 0;

      for (let seed = 0; seed < GAMES; seed += 1) {
        const rng = seededRng(count * 7919 + seed);
        let game = startGame(
          {
            playerIds: ids,
            settings: randomSettings(count, rng, seed % 2 === 1),
          },
          rng,
        );
        const seen = new Set<string>();

        while (game.phase.name !== "game_over") {
          const step = `${game.phase.name}:${game.lady?.pastHolderIds.length ?? 0}`;

          if (!seen.has(step)) {
            seen.add(step);
            assassinations += game.phase.name === "assassination" ? 1 : 0;

            for (const viewer of ids) {
              const known = JSON.stringify(knowledgeFor(game, viewer));
              const view = bytes(game, viewer);
              const others = ids.filter((id) => id !== viewer);
              const othersResults = Object.keys(game.ladyResults).some(
                (holder) => holder !== viewer,
              );

              if (othersResults) {
                flipped += 1;
                expect(bytes(flipOthersResults(game, viewer), viewer)).toBe(
                  view,
                );
              }

              for (const [i, a] of others.entries()) {
                for (const b of others.slice(i + 1)) {
                  const swapped = swapRoles(game, a, b);

                  if (JSON.stringify(knowledgeFor(swapped, viewer)) === known) {
                    compared += 1;
                    expect(bytes(swapped, viewer)).toBe(view);
                  }
                }
              }
            }
          }

          if (game.phase.name === "assassination") {
            break;
          }

          const { actor, action } = legalMove(game, rng);
          const next = applyAction(game, actor, action, NOW);

          if (!next.ok) {
            throw new Error(next.error.message);
          }

          game = next.state;
        }
      }

      expect(compared).toBeGreaterThan(0);
      expect(assassinations).toBeGreaterThan(0);
      expect(flipped).toBeGreaterThan(0);
    }, 30_000);
  }
});

describe("projectView (turn timer, issue 143)", () => {
  const TIMED: GameSettings = {
    optionalRoles: [],
    ladyOfTheLake: false,
    turnTimer: 30,
  };

  it("sends the deadline with the server's clock in a timed phase", () => {
    const { state, ids } = inGame(BASIC, () => ({
      settings: TIMED,
      phase: { name: "team_building", draftIds: [], deadline: NOW + 30_000 },
    }));

    expect(gameViewOf(state, at(ids, 0)).turn).toEqual({
      endsAt: NOW + 30_000,
      serverNow: NOW,
    });
    expect(gameViewOf(state, at(ids, 0)).settings.turnTimer).toBe(30);
  });

  it("sends no turn in an untimed phase or with the timer off", () => {
    const assassination = inGame(BASIC, () => ({
      settings: TIMED,
      phase: { name: "assassination" },
    }));
    const off = inGame(BASIC, () => ({
      phase: { name: "team_building", draftIds: [], deadline: null },
    }));

    expect(
      gameViewOf(assassination.state, at(assassination.ids, 0)).turn,
    ).toBeNull();
    expect(gameViewOf(off.state, at(off.ids, 0)).turn).toBeNull();
  });

  it("times the Lady's turn, and a timed-out pick tells only the holder the answer", () => {
    const { state, ids } = inGame(BASIC, (seats) => ({
      settings: { ...TIMED, ladyOfTheLake: true },
      questIndex: 2,
      phase: { name: "lady", deadline: NOW + 30_000 },
      lady: { holderId: at(seats, 1), pastHolderIds: [] },
    }));

    for (const viewer of ids) {
      expect(gameViewOf(state, viewer).turn).toEqual({
        endsAt: NOW + 30_000,
        serverNow: NOW,
      });
    }

    if (!state.game) {
      throw new Error("no game");
    }

    const game = expireTurn(state.game, NOW + 30_000, seededRng(3));
    const after = { ...state, game };
    const holder = at(ids, 1);
    const targetId = game.lady?.holderId ?? "";
    const alignment = ROLES[game.roles[targetId] ?? "servant"].alignment;

    expect(gameViewOf(after, holder).you.ladyResults).toEqual([
      { playerId: targetId, alignment },
    ]);

    for (const viewer of ids.filter((id) => id !== holder)) {
      const view = gameViewOf(after, viewer);

      expect(view.you.ladyResults).toEqual([]);
      expect(view.timeouts).toEqual([
        { kind: "lady", questIndex: 2, fromId: holder, toId: targetId },
      ]);
      expect(view.ladyLog).toEqual([{ holderId: holder, targetId }]);
    }
  });

  it("with the timer on, sends how many quest cards are in, never who played", () => {
    const { state, ids } = inGame(BASIC, (seats) => ({
      settings: TIMED,
      phase: {
        name: "quest",
        teamIds: [at(seats, 0), at(seats, 3)],
        cards: { [at(seats, 3)]: "fail" },
        deadline: NOW + 30_000,
      },
    }));

    for (const viewer of ids) {
      const { phase } = gameViewOf(state, viewer);

      expect(phase).toMatchObject({ name: "quest", playedCount: 1 });
      expect(phase).not.toHaveProperty("playedIds");
    }

    expect(gameViewOf(state, at(ids, 3)).phase).toMatchObject({
      yourCard: "fail",
    });
    expect(gameViewOf(state, at(ids, 0)).phase).toMatchObject({
      yourCard: null,
    });
  });

  it("with the timer off, still names who has played", () => {
    const { state, ids } = inGame(BASIC, (seats) => ({
      phase: {
        name: "quest",
        teamIds: [at(seats, 0), at(seats, 3)],
        cards: { [at(seats, 3)]: "success" },
        deadline: null,
      },
    }));

    expect(gameViewOf(state, at(ids, 1)).phase).toMatchObject({
      playedCount: 1,
      playedIds: [at(ids, 3)],
    });
  });

  it("sends every viewer the same timeout log, with no one named for a quest", () => {
    const { state, ids } = inGame(BASIC, (seats) => ({
      settings: TIMED,
      phase: { name: "team_building", draftIds: [], deadline: NOW + 30_000 },
      timeouts: [
        { kind: "vote", questIndex: 0, playerIds: [at(seats, 2)] },
        { kind: "quest", questIndex: 0 },
        {
          kind: "lead",
          questIndex: 1,
          fromId: at(seats, 1),
          toId: at(seats, 2),
        },
      ],
    }));
    const logs = ids.map((viewer) => gameViewOf(state, viewer).timeouts);

    for (const log of logs) {
      expect(log).toEqual(state.game?.timeouts);
      expect(log).not.toBe(state.game?.timeouts);
      expect(log[1]).toEqual({ kind: "quest", questIndex: 0 });
    }
  });
});

const WATCH_NEVER = [
  "you",
  "role",
  "alignment",
  "knowledge",
  "ladyResults",
  "youConfirmed",
  "yourVote",
  "onTeam",
  "yourCard",
  "playedIds",
  "assassinId",
  "candidateIds",
  "token",
  "tokenHash",
  "screenRequests",
  "screens",
];

function watchLeaks(view: unknown, game: GameState | null): Array<string> {
  const json = JSON.stringify(view);
  const over = game?.phase.name === "game_over";
  const found = WATCH_NEVER.flatMap((key) =>
    json.includes(`"${key}":`) ? [`field "${key}"`] : [],
  );

  for (const [path, value] of strings(JSON.parse(json))) {
    const finalRoles = over && path.startsWith("game.phase.roles.");

    if (ALIGNMENTS.has(value) && !(over && path === "game.phase.winner")) {
      found.push(`alignment "${value}" at ${path}`);
    }

    if (
      ROLE_NAMES.has(value) &&
      !finalRoles &&
      !/^settings\.optionalRoles\.\d$/.test(path)
    ) {
      found.push(`role "${value}" at ${path}`);
    }

    if (VOTES.has(value) && !/^game\.proposals\.\d+\.votes\./.test(path)) {
      found.push(`vote "${value}" at ${path}`);
    }

    if (CARDS.has(value) && !/^game\.quests\.\d\.status$/.test(path)) {
      found.push(`card "${value}" at ${path}`);
    }
  }

  return found;
}

function scramble(game: GameState): GameState {
  const roles = game.playerIds.map((id) => game.roles[id] ?? "servant");
  const { phase } = game;
  const flipped: Phase =
    phase.name === "team_vote"
      ? {
          ...phase,
          votes: Object.fromEntries(
            Object.entries(phase.votes).map(([id, v]) => [
              id,
              v === "approve" ? "reject" : "approve",
            ]),
          ),
        }
      : phase.name === "quest"
        ? {
            ...phase,
            cards: Object.fromEntries(
              Object.entries(phase.cards).map(([id, c]) => [
                id,
                c === "fail" ? "success" : "fail",
              ]),
            ),
          }
        : phase;

  return {
    ...game,
    roles: Object.fromEntries(
      game.playerIds.map((id, i) => [id, at(roles, (i + 1) % roles.length)]),
    ),
    ladyResults: Object.fromEntries(
      Object.entries(game.ladyResults).map(([holder, results]) => [
        holder,
        results.map((r) => ({
          ...r,
          alignment: r.alignment === "good" ? "evil" : "good",
        })),
      ]),
    ),
    phase: flipped,
  };
}

describe("projectWatchView (Phase 6)", () => {
  const TIMERS: Array<GameSettings["turnTimer"]> = [null, 30];
  const SCREEN = { id: "47", tokenHash: "f".repeat(64), admittedAt: NOW };

  function phases(
    timer: GameSettings["turnTimer"],
  ): Array<(seats: Array<PlayerId>) => { phase: Phase } & Partial<GameState>> {
    const deadline = timer === null ? null : NOW + timer * 1000;
    const settings: GameSettings = {
      optionalRoles: ["percival", "morgana"],
      ladyOfTheLake: true,
      turnTimer: timer,
    };
    const lady = (seats: Array<PlayerId>) => ({
      settings,
      lady: { holderId: at(seats, 2), pastHolderIds: [at(seats, 4)] },
      ladyResults: {
        [at(seats, 4)]: [
          { playerId: at(seats, 2), alignment: "good" as const },
        ],
      },
      proposals: [
        {
          questIndex: 0,
          leaderId: at(seats, 0),
          team: [at(seats, 0), at(seats, 1)],
          votes: Object.fromEntries(
            seats.map((id, i) => [id, i < 3 ? "approve" : "reject"] as const),
          ),
          approved: true,
        },
      ],
      quests: [
        {
          team: [at(seats, 0), at(seats, 1)],
          failCount: 1,
          outcome: "fail" as const,
        },
      ],
      questIndex: 1,
    });

    return [
      (seats) => ({
        settings,
        phase: { name: "role_reveal", confirmedIds: [at(seats, 3)] },
      }),
      (seats) => ({
        ...lady(seats),
        phase: { name: "team_building", draftIds: [at(seats, 3)], deadline },
      }),
      (seats) => ({
        ...lady(seats),
        phase: {
          name: "team_vote",
          teamIds: [at(seats, 0), at(seats, 3), at(seats, 4)],
          votes: { [at(seats, 3)]: "reject", [at(seats, 1)]: "approve" },
          deadline,
        },
      }),
      (seats) => ({
        ...lady(seats),
        phase: {
          name: "quest",
          teamIds: [at(seats, 0), at(seats, 3), at(seats, 4)],
          cards: { [at(seats, 3)]: "fail", [at(seats, 0)]: "success" },
          deadline,
        },
      }),
      (seats) => ({ ...lady(seats), phase: { name: "lady", deadline: null } }),
      (seats) => ({ ...lady(seats), phase: { name: "assassination" } }),
      (seats) => ({
        ...lady(seats),
        phase: {
          name: "game_over",
          winner: "good",
          reason: "merlin_survived",
          assassinTargetId: at(seats, 1),
        },
      }),
    ];
  }

  it("shows the lobby's public facts and nothing about any seat's viewer @6-check-1", () => {
    const { state, ids } = room(5);
    const connected = new Set(ids.slice(0, 4));
    const view = projectWatchView(
      { ...state, screens: [SCREEN] },
      connected,
      NOW,
    );
    const seatView = projectView(state, at(ids, 0), connected, NOW, NO_SCREENS);

    if (seatView.stage !== "lobby") {
      throw new Error("expected a lobby view");
    }

    expect(view).toEqual({
      stage: "watch",
      code: "BCDF",
      players: seatView.players,
      settings: seatView.settings,
      startBlockers: seatView.startBlockers,
      endedEarlyBy: null,
      game: null,
    });
    expect(watchLeaks(view, null)).toEqual([]);
  });

  it("names who ended the last game early in every lobby view and the watch lobby view, also once they have left @6g-check-5", () => {
    const { state, ids } = inGame(BASIC, () => ({
      phase: { name: "assassination" },
    }));
    const connected = new Set(ids);
    const host = at(ids, 0);
    const ended = endRoomGame(state, host);
    const left = leaveRoom(ended, host, connected);

    if (!left) {
      throw new Error("the room ended with its host");
    }

    for (const lobby of [ended, left]) {
      const views = [
        ...lobby.players.map((p) =>
          projectView(lobby, p.id, connected, NOW, NO_SCREENS),
        ),
        projectWatchView(lobby, connected, NOW),
      ];

      expect(
        views.map((view) => "endedEarlyBy" in view && view.endedEarlyBy),
      ).toEqual(views.map(() => host));
    }

    expect(left.players).toHaveLength(4);
  });

  for (const timer of TIMERS) {
    it(`leaks nothing in any phase with the timer ${timer === null ? "off" : "on"} @6-check-1`, () => {
      const names = new Set<string>();

      for (const setup of phases(timer)) {
        const { state, ids } = inGame(
          ["merlin", "percival", "morgana", "assassin", "servant"],
          setup,
        );
        const game = state.game;

        if (!game) {
          throw new Error("no game");
        }

        const withScreen = { ...state, screens: [SCREEN] };
        const view = projectWatchView(withScreen, new Set(ids), NOW);

        names.add(game.phase.name);
        expect(watchLeaks(view, game)).toEqual([]);
        expect(JSON.stringify(view)).not.toContain(SCREEN.tokenHash);

        if (game.phase.name !== "game_over") {
          expect(
            JSON.stringify(
              projectWatchView(
                { ...withScreen, game: scramble(game) },
                new Set(ids),
                NOW,
              ),
            ),
          ).toBe(JSON.stringify(view));
        }
      }

      expect([...names]).toEqual([
        "role_reveal",
        "team_building",
        "team_vote",
        "quest",
        "lady",
        "assassination",
        "game_over",
      ]);
    });
  }

  it("carries the public game part: who has voted, how many cards are in, the Lady's log and the turn @6-check-1", () => {
    const all = phases(30);
    const [vote, quest, assassination, over] = [2, 3, 5, 6].map((i) =>
      at(all, i),
    );

    if (!vote || !quest || !assassination || !over) {
      throw new Error("missing phase");
    }

    const voting = inGame(BASIC, vote);
    const questing = inGame(BASIC, quest);
    const seats = voting.ids;

    const gameOf = (t: Table) => {
      const view = projectWatchView(t.state, new Set(t.ids), NOW);

      if (!view.game) {
        throw new Error("expected a game");
      }

      return view.game;
    };

    expect(gameOf(voting).phase).toEqual({
      name: "team_vote",
      teamIds: [at(seats, 0), at(seats, 3), at(seats, 4)],
      votedIds: [at(seats, 1), at(seats, 3)],
    });
    expect(gameOf(questing).phase).toEqual({
      name: "quest",
      teamIds: [0, 3, 4].map((i) => at(questing.ids, i)),
      playedCount: 2,
    });
    expect(gameOf(voting)).toMatchObject({
      questIndex: 1,
      ladyHolderId: at(seats, 2),
      ladyLog: [{ holderId: at(seats, 4), targetId: at(seats, 2) }],
      score: { good: 0, evil: 1 },
      turn: { endsAt: NOW + 30_000, serverNow: NOW },
      timeouts: [],
    });
    expect(gameOf(inGame(BASIC, assassination)).phase).toEqual({
      name: "assassination",
    });

    const ended = inGame(BASIC, over);

    expect(gameOf(ended).phase).toEqual({
      name: "game_over",
      winner: "good",
      reason: "merlin_survived",
      roles: ended.state.game?.roles,
      assassinTargetId: at(ended.ids, 1),
    });
  });

  it("has the same public game part as every seat's view @6-check-1", () => {
    for (const setup of phases(null)) {
      const { state, ids } = inGame(BASIC, setup);
      const watch = projectWatchView(state, new Set(ids), NOW);
      const seat = gameViewOf(state, at(ids, 1));
      const {
        stage: _s,
        you: _y,
        bigScreen: _b,
        phase: _p,
        code,
        players,
        settings,
        ...shared
      } = seat;

      expect(watch).toMatchObject({ stage: "watch", code, players, settings });
      expect(watch.game).toMatchObject(shared);
    }
  });

  it("catches a planted leak of each kind", () => {
    const { state, ids } = inGame(BASIC, at(phases(null), 2));
    const game = state.game;
    const view = projectWatchView(state, new Set(ids), NOW);

    if (!game || !view.game) {
      throw new Error("no game");
    }

    const planted = (
      leak: Record<string, string | Array<string> | Record<string, string>>,
    ) => watchLeaks({ ...view, game: { ...view.game, ...leak } }, game);

    expect(watchLeaks(view, game)).toEqual([]);
    expect(
      planted({ phase: { name: "team_vote", yourVote: "approve" } }),
    ).toHaveLength(2);
    expect(planted({ extra: { [at(ids, 3)]: "assassin" } })).toHaveLength(1);
    expect(planted({ extra: { [at(ids, 3)]: "fail" } })).toHaveLength(1);
    expect(planted({ extra: "evil" })).toHaveLength(1);
    expect(planted({ playedIds: [] })).toHaveLength(1);
  });

  const GAMES = 20;

  for (let count = MIN_PLAYERS; count <= MAX_PLAYERS; count += 1) {
    it(`${GAMES} seeded ${count}-player games leak nothing to a big screen at any step @6-check-1`, () => {
      const { state, ids } = room(count);
      const connected = new Set(ids);
      let views = 0;

      for (let seed = 0; seed < GAMES; seed += 1) {
        const rng = seededRng(count * 3571 + seed);
        let game = startGame(
          {
            playerIds: ids,
            settings: randomSettings(count, rng, seed % 2 === 1),
          },
          rng,
        );

        for (;;) {
          const view = projectWatchView({ ...state, game }, connected, NOW);

          views += 1;
          expect(watchLeaks(view, game)).toEqual([]);

          if (game.phase.name === "game_over") {
            break;
          }

          expect(
            JSON.stringify(
              projectWatchView(
                { ...state, game: scramble(game) },
                connected,
                NOW,
              ),
            ),
          ).toBe(JSON.stringify(view));

          const { actor, action } = legalMove(game, rng);
          const next = applyAction(game, actor, action, NOW);

          if (!next.ok) {
            throw new Error(next.error.message);
          }

          game = next.state;
        }
      }

      expect(views).toBeGreaterThan(GAMES * 10);
    }, 30_000);
  }
});

describe("projectView (big screens, Phase 6)", () => {
  const live: LiveScreens = { bigScreen: true, screenRequests: ["47", "12"] };

  it("tells every seat whether a big screen is attached @6-check-1", () => {
    const { state, ids } = room(5);
    const connected = new Set(ids);

    for (const viewer of ids) {
      expect(projectView(state, viewer, connected, NOW, live).bigScreen).toBe(
        true,
      );
      expect(
        projectView(state, viewer, connected, NOW, NO_SCREENS).bigScreen,
      ).toBe(false);
    }

    const { state: playing, ids: seats } = inGame(BASIC, () => ({
      phase: { name: "role_reveal", confirmedIds: [] },
    }));

    expect(
      projectView(playing, at(seats, 2), new Set(seats), NOW, live).bigScreen,
    ).toBe(true);
  });

  it("lists the waiting big screens to the host only @6-check-1", () => {
    const { state, ids } = room(5);
    const { state: playing, ids: seats } = inGame(BASIC, () => ({
      phase: { name: "team_building", draftIds: [], deadline: null },
    }));

    expect(
      projectView(state, at(ids, 0), new Set(ids), NOW, live).you,
    ).toMatchObject({
      isHost: true,
      screenRequests: ["47", "12"],
    });
    expect(
      projectView(playing, at(seats, 0), new Set(seats), NOW, live).you
        .screenRequests,
    ).toEqual(["47", "12"]);

    for (const [i, viewer] of ids.entries()) {
      const lobbyView = projectView(state, viewer, new Set(ids), NOW, live);
      const gameView = projectView(
        playing,
        at(seats, i),
        new Set(seats),
        NOW,
        live,
      );

      if (i > 0) {
        expect(lobbyView.you.screenRequests).toEqual([]);
        expect(gameView.you.screenRequests).toEqual([]);
        expect(JSON.stringify(lobbyView)).not.toContain('"47"');
        expect(JSON.stringify(gameView)).not.toContain('"47"');
      }
    }
  });

  it("copies the live list instead of passing it through", () => {
    const { state, ids } = room(5);
    const view = projectView(state, at(ids, 0), new Set(ids), NOW, live);

    expect(view.you.screenRequests).not.toBe(live.screenRequests);
  });
});
