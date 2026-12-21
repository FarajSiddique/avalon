import { describe, expect, it } from "vitest";
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  QUEST_TEAM_SIZES,
  REVEAL_GRACE_MS,
  TEAM_BALANCE,
  isPlayerCount,
} from "@/shared/constants";
import type { ErrorCode, GameAction } from "@/shared/protocol";
import { ROLES } from "@/shared/roles";
import type { GameSettings, PlayerId, WinReason } from "@/shared/views";
import {
  applyAction,
  expireTurn,
  ladyEligible as ladyEligibleOf,
  leaderId,
  startGame,
  turnDeadline,
  type ActionResult,
} from "./engine";
import { anyMove, legalMove, randomSettings } from "./random-play";
import { seededRng } from "./rng";
import type { Rng } from "./rng";
import type { GameState, Phase } from "./state";

const NOW = 1_000_000;

const NO_OPTIONS: GameSettings = {
  optionalRoles: [],
  ladyOfTheLake: false,
  turnTimer: null,
};

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }

    Object.freeze(value);
  }

  return value;
}

function game(phase: Phase, over: Partial<GameState> = {}): GameState {
  return deepFreeze({
    playerIds: ["p1", "p2", "p3", "p4", "p5"],
    roles: {
      p1: "merlin",
      p2: "servant",
      p3: "servant",
      p4: "assassin",
      p5: "minion",
    },
    settings: NO_OPTIONS,
    questIndex: 0,
    leaderIndex: 0,
    rejections: 0,
    quests: [],
    proposals: [],
    phase,
    lady: null,
    ladyResults: {},
    timeouts: [],
    ...over,
  });
}

function expectOk(result: ActionResult): GameState {
  if (!result.ok) {
    throw new Error(`refused: ${result.error.code} ${result.error.message}`);
  }

  return result.state;
}

function allVote(
  state: GameState,
  votes: Record<PlayerId, "approve" | "reject">,
): GameState {
  let s = state;

  for (const [id, vote] of Object.entries(votes)) {
    s = expectOk(applyAction(s, id, { type: "vote", vote }, NOW));
  }

  return s;
}

const approveAll = {
  p1: "approve",
  p2: "approve",
  p3: "approve",
  p4: "approve",
  p5: "approve",
} as const;

describe("startGame", () => {
  it.each([5, 6, 7, 8, 9, 10])(
    "deals %i players the right balance in role_reveal",
    (count) => {
      const playerIds = Array.from({ length: count }, (_, i) => `p${i}`);
      const state = startGame(
        { playerIds, settings: NO_OPTIONS },
        seededRng(count),
      );
      const roles = Object.values(state.roles);
      const evil = roles.filter((r) => ROLES[r].alignment === "evil").length;

      if (!isPlayerCount(count)) {
        throw new Error("bad count");
      }

      expect(state.playerIds).toEqual(playerIds);
      expect(Object.keys(state.roles)).toEqual(playerIds);
      expect(evil).toBe(TEAM_BALANCE[count].evil);
      expect(roles).toContain("merlin");
      expect(roles).toContain("assassin");
      expect(state.leaderIndex).toBeGreaterThanOrEqual(0);
      expect(state.leaderIndex).toBeLessThan(count);
      expect(state.phase).toEqual({ name: "role_reveal", confirmedIds: [] });
      expect(state).toMatchObject({
        questIndex: 0,
        rejections: 0,
        quests: [],
        proposals: [],
      });
      // oxlint-disable-next-line unicorn/prefer-structured-clone -- proves the state survives JSON
      expect(JSON.parse(JSON.stringify(state))).toEqual(state);
    },
  );

  it("gives the same game for the same seed", () => {
    const input = {
      playerIds: ["a", "b", "c", "d", "e", "f", "g"],
      settings: NO_OPTIONS,
    };

    expect(startGame(input, seededRng(5))).toEqual(
      startGame(input, seededRng(5)),
    );
  });

  it("throws on a seat listed twice, which would drop a role", () => {
    const playerIds = ["a", "b", "c", "d", "a"];

    expect(() =>
      startGame({ playerIds, settings: NO_OPTIONS }, seededRng(1)),
    ).toThrow("twice");
  });

  it.each([4, 11])("throws for %i players", (count) => {
    const playerIds = Array.from({ length: count }, (_, i) => `p${i}`);

    expect(() =>
      startGame({ playerIds, settings: NO_OPTIONS }, seededRng(1)),
    ).toThrow();
  });

  it("throws on a settings blocker", () => {
    expect(() =>
      startGame(
        {
          playerIds: ["a", "b", "c", "d", "e"],
          settings: {
            optionalRoles: ["morgana", "mordred"],
            ladyOfTheLake: false,
            turnTimer: null,
          },
        },
        seededRng(1),
      ),
    ).toThrow();
  });
});

describe("applyAction transitions", () => {
  const cases: Array<{
    name: string;
    from: GameState;
    actor: PlayerId;
    action: GameAction;
    expected: Partial<GameState>;
  }> = [
    {
      name: "confirm_role records a confirmation",
      from: game({ name: "role_reveal", confirmedIds: ["p2"] }),
      actor: "p1",
      action: { type: "confirm_role" },
      expected: { phase: { name: "role_reveal", confirmedIds: ["p2", "p1"] } },
    },
    {
      name: "the last confirm_role starts team building",
      from: game({
        name: "role_reveal",
        confirmedIds: ["p1", "p2", "p3", "p4"],
      }),
      actor: "p5",
      action: { type: "confirm_role" },
      expected: {
        phase: { name: "team_building", deadline: null, draftIds: [] },
      },
    },
    {
      name: "draft_team shows the leader's draft",
      from: game({ name: "team_building", deadline: null, draftIds: [] }),
      actor: "p1",
      action: { type: "draft_team", playerIds: ["p3"] },
      expected: {
        phase: { name: "team_building", deadline: null, draftIds: ["p3"] },
      },
    },
    {
      name: "draft_team may clear the draft",
      from: game({
        name: "team_building",
        deadline: null,
        draftIds: ["p3", "p4"],
      }),
      actor: "p1",
      action: { type: "draft_team", playerIds: [] },
      expected: {
        phase: { name: "team_building", deadline: null, draftIds: [] },
      },
    },
    {
      name: "propose_team opens the vote (the leader may include themselves)",
      from: game({ name: "team_building", deadline: null, draftIds: [] }),
      actor: "p1",
      action: { type: "propose_team", playerIds: ["p1", "p4"] },
      expected: {
        phase: {
          name: "team_vote",
          deadline: null,
          teamIds: ["p1", "p4"],
          votes: {},
        },
      },
    },
    {
      name: "a vote is stored until every vote is in",
      from: game({
        name: "team_vote",
        deadline: null,
        teamIds: ["p1", "p2"],
        votes: { p2: "reject" },
      }),
      actor: "p3",
      action: { type: "vote", vote: "approve" },
      expected: {
        phase: {
          name: "team_vote",
          deadline: null,
          teamIds: ["p1", "p2"],
          votes: { p2: "reject", p3: "approve" },
        },
        proposals: [],
      },
    },
    {
      name: "the last vote, a strict majority, sends the team on the quest",
      from: game(
        {
          name: "team_vote",
          deadline: null,
          teamIds: ["p1", "p2"],
          votes: { p1: "approve", p2: "approve", p3: "reject", p4: "reject" },
        },
        { rejections: 2 },
      ),
      actor: "p5",
      action: { type: "vote", vote: "approve" },
      expected: {
        leaderIndex: 1,
        rejections: 0,
        phase: {
          name: "quest",
          deadline: null,
          teamIds: ["p1", "p2"],
          cards: {},
        },
        proposals: [
          {
            questIndex: 0,
            leaderId: "p1",
            team: ["p1", "p2"],
            votes: {
              p1: "approve",
              p2: "approve",
              p3: "reject",
              p4: "reject",
              p5: "approve",
            },
            approved: true,
          },
        ],
      },
    },
    {
      name: "the last vote, a majority of Reject, passes the lead clockwise",
      from: game(
        {
          name: "team_vote",
          deadline: null,
          teamIds: ["p1", "p2"],
          votes: { p1: "approve", p2: "approve", p3: "reject", p4: "reject" },
        },
        { leaderIndex: 4, rejections: 3 },
      ),
      actor: "p5",
      action: { type: "vote", vote: "reject" },
      expected: {
        leaderIndex: 0,
        rejections: 4,
        phase: { name: "team_building", deadline: null, draftIds: [] },
      },
    },
    {
      name: "a tie rejects (six players, three each)",
      from: {
        ...game({
          name: "team_vote",
          deadline: null,
          teamIds: ["p1", "p2"],
          votes: {
            p1: "approve",
            p2: "approve",
            p3: "approve",
            p4: "reject",
            p5: "reject",
          },
        }),
        playerIds: ["p1", "p2", "p3", "p4", "p5", "p6"],
        roles: {
          p1: "merlin",
          p2: "servant",
          p3: "servant",
          p4: "servant",
          p5: "assassin",
          p6: "minion",
        },
      },
      actor: "p6",
      action: { type: "vote", vote: "reject" },
      expected: {
        rejections: 1,
        phase: { name: "team_building", deadline: null, draftIds: [] },
      },
    },
    {
      name: "the fifth rejection in a row ends the game for Evil",
      from: game(
        {
          name: "team_vote",
          deadline: null,
          teamIds: ["p1", "p2"],
          votes: { p1: "reject", p2: "reject", p3: "reject", p4: "reject" },
        },
        { rejections: 4 },
      ),
      actor: "p5",
      action: { type: "vote", vote: "approve" },
      expected: {
        rejections: 5,
        phase: {
          name: "game_over",
          winner: "evil",
          reason: "five_rejections",
          assassinTargetId: null,
        },
      },
    },
    {
      name: "a card is stored until the team has played",
      from: game({
        name: "quest",
        deadline: null,
        teamIds: ["p1", "p4"],
        cards: {},
      }),
      actor: "p4",
      action: { type: "play_card", card: "fail" },
      expected: {
        phase: {
          name: "quest",
          deadline: null,
          teamIds: ["p1", "p4"],
          cards: { p4: "fail" },
        },
      },
    },
    {
      name: "the last card of a clean quest: success, next quest, cards gone",
      from: game(
        {
          name: "quest",
          deadline: null,
          teamIds: ["p1", "p4"],
          cards: { p4: "success" },
        },
        { leaderIndex: 1 },
      ),
      actor: "p1",
      action: { type: "play_card", card: "success" },
      expected: {
        questIndex: 1,
        leaderIndex: 1,
        quests: [{ team: ["p1", "p4"], failCount: 0, outcome: "success" }],
        phase: { name: "team_building", deadline: null, draftIds: [] },
      },
    },
    {
      name: "one Fail fails a quest and only the count is kept",
      from: game({
        name: "quest",
        deadline: null,
        teamIds: ["p1", "p4"],
        cards: { p1: "success" },
      }),
      actor: "p4",
      action: { type: "play_card", card: "fail" },
      expected: {
        quests: [{ team: ["p1", "p4"], failCount: 1, outcome: "fail" }],
        phase: { name: "team_building", deadline: null, draftIds: [] },
      },
    },
    {
      name: "the third failed quest ends the game for Evil",
      from: game(
        {
          name: "quest",
          deadline: null,
          teamIds: ["p4", "p5"],
          cards: { p5: "success" },
        },
        {
          questIndex: 2,
          quests: [
            { team: ["p4", "p5"], failCount: 1, outcome: "fail" },
            { team: ["p4", "p5", "p1"], failCount: 2, outcome: "fail" },
          ],
        },
      ),
      actor: "p4",
      action: { type: "play_card", card: "fail" },
      expected: {
        questIndex: 2,
        phase: {
          name: "game_over",
          winner: "evil",
          reason: "three_quests_failed",
          assassinTargetId: null,
        },
      },
    },
    {
      name: "the third successful quest goes to the assassination",
      from: game(
        {
          name: "quest",
          deadline: null,
          teamIds: ["p1", "p2"],
          cards: { p1: "success" },
        },
        {
          questIndex: 3,
          quests: [
            { team: ["p1", "p2"], failCount: 0, outcome: "success" },
            { team: ["p1", "p2", "p4"], failCount: 1, outcome: "fail" },
            { team: ["p1", "p2"], failCount: 0, outcome: "success" },
          ],
        },
      ),
      actor: "p2",
      action: { type: "play_card", card: "success" },
      expected: { phase: { name: "assassination" } },
    },
  ];

  it.each(cases)("$name", ({ from, actor, action, expected }) => {
    const state = expectOk(applyAction(deepFreeze(from), actor, action, NOW));

    expect({ ...state, ...expected }).toEqual(state);

    expect(state.playerIds).toEqual(from.playerIds);
    expect(state.roles).toEqual(from.roles);
  });

  it.each([
    [7, 3, 1, "success"],
    [7, 3, 2, "fail"],
    [6, 3, 1, "fail"],
    [7, 2, 1, "fail"],
  ] as const)(
    "%i players, quest index %i, %i Fail cards: %s",
    (count, questIndex, fails, outcome) => {
      const playerIds = Array.from({ length: count }, (_, i) => `p${i + 1}`);
      const roles = Object.fromEntries(
        playerIds.map((id, i) => [
          id,
          i < 3 ? ("minion" as const) : ("servant" as const),
        ]),
      );
      const team = playerIds.slice(0, QUEST_TEAM_SIZES[count][questIndex]);
      let state: GameState = {
        ...game({ name: "quest", deadline: null, teamIds: team, cards: {} }),
        playerIds,
        roles,
        questIndex,
      };

      for (const [i, id] of team.entries()) {
        state = expectOk(
          applyAction(
            state,
            id,
            {
              type: "play_card",
              card: i < fails ? "fail" : "success",
            },
            NOW,
          ),
        );
      }

      expect(state.quests.at(-1)).toEqual({ team, failCount: fails, outcome });
    },
  );
});

const goodWon = {
  questIndex: 3,
  quests: [
    { team: ["p1", "p2"], failCount: 0, outcome: "success" },
    { team: ["p1", "p2", "p4"], failCount: 1, outcome: "fail" },
    { team: ["p1", "p2"], failCount: 0, outcome: "success" },
    { team: ["p1", "p2", "p3"], failCount: 0, outcome: "success" },
  ],
} satisfies Partial<GameState>;

describe("the four endings", () => {
  const cases: Array<{
    name: string;
    from: GameState;
    actor: PlayerId;
    action: GameAction;
    ending: Phase;
  }> = [
    {
      name: "five rejections in a row: Evil",
      from: game(
        {
          name: "team_vote",
          deadline: null,
          teamIds: ["p1", "p2"],
          votes: { p1: "reject", p2: "reject", p3: "reject", p4: "reject" },
        },
        { rejections: 4 },
      ),
      actor: "p5",
      action: { type: "vote", vote: "reject" },
      ending: {
        name: "game_over",
        winner: "evil",
        reason: "five_rejections",
        assassinTargetId: null,
      },
    },
    {
      name: "three failed quests: Evil",
      from: game(
        {
          name: "quest",
          deadline: null,
          teamIds: ["p4", "p5"],
          cards: { p5: "fail" },
        },
        {
          questIndex: 2,
          quests: [
            { team: ["p4", "p5"], failCount: 1, outcome: "fail" },
            { team: ["p4", "p5", "p1"], failCount: 2, outcome: "fail" },
          ],
        },
      ),
      actor: "p4",
      action: { type: "play_card", card: "fail" },
      ending: {
        name: "game_over",
        winner: "evil",
        reason: "three_quests_failed",
        assassinTargetId: null,
      },
    },
    {
      name: "the Assassin names Merlin: Evil",
      from: game({ name: "assassination" }, goodWon),
      actor: "p4",
      action: { type: "assassinate", targetId: "p1" },
      ending: {
        name: "game_over",
        winner: "evil",
        reason: "merlin_assassinated",
        assassinTargetId: "p1",
      },
    },
    {
      name: "the Assassin names a Servant: Good",
      from: game({ name: "assassination" }, goodWon),
      actor: "p4",
      action: { type: "assassinate", targetId: "p3" },
      ending: {
        name: "game_over",
        winner: "good",
        reason: "merlin_survived",
        assassinTargetId: "p3",
      },
    },
    {
      name: "the Assassin names Oberon, a valid candidate: Good",
      from: game(
        { name: "assassination" },
        {
          ...goodWon,
          roles: {
            p1: "merlin",
            p2: "servant",
            p3: "servant",
            p4: "assassin",
            p5: "oberon",
          },
        },
      ),
      actor: "p4",
      action: { type: "assassinate", targetId: "p5" },
      ending: {
        name: "game_over",
        winner: "good",
        reason: "merlin_survived",
        assassinTargetId: "p5",
      },
    },
  ];

  it.each(cases)("$name", ({ from, actor, action, ending }) => {
    const state = expectOk(applyAction(from, actor, action, NOW));

    expect(state.phase).toEqual(ending);
    expect(state.roles).toEqual(from.roles);
    expect(state.playerIds).toEqual(from.playerIds);
  });
});

describe("applyAction refusals", () => {
  const building = game({
    name: "team_building",
    deadline: null,
    draftIds: [],
  });
  const assassinating = game({ name: "assassination" });
  const voting = game({
    name: "team_vote",
    deadline: null,
    teamIds: ["p1", "p4"],
    votes: { p2: "approve" },
  });
  const questing = game({
    name: "quest",
    deadline: null,
    teamIds: ["p1", "p4"],
    cards: { p4: "success" },
  });

  const cases: Array<{
    name: string;
    from: GameState;
    actor: PlayerId;
    action: GameAction;
    code: ErrorCode;
  }> = [
    {
      name: "a stranger acts",
      from: building,
      actor: "zz",
      action: { type: "confirm_role" },
      code: "NOT_IN_ROOM",
    },
    {
      name: "confirm_role outside role_reveal",
      from: building,
      actor: "p1",
      action: { type: "confirm_role" },
      code: "NOT_ALLOWED",
    },
    {
      name: "confirm_role twice",
      from: game({ name: "role_reveal", confirmedIds: ["p1"] }),
      actor: "p1",
      action: { type: "confirm_role" },
      code: "NOT_ALLOWED",
    },
    {
      name: "draft_team outside team_building",
      from: voting,
      actor: "p1",
      action: { type: "draft_team", playerIds: [] },
      code: "NOT_ALLOWED",
    },
    {
      name: "draft_team by someone not leading",
      from: building,
      actor: "p2",
      action: { type: "draft_team", playerIds: ["p2"] },
      code: "NOT_ALLOWED",
    },
    {
      name: "draft_team too big",
      from: building,
      actor: "p1",
      action: { type: "draft_team", playerIds: ["p1", "p2", "p3"] },
      code: "INVALID_PAYLOAD",
    },
    {
      name: "draft_team with a stranger",
      from: building,
      actor: "p1",
      action: { type: "draft_team", playerIds: ["zz"] },
      code: "INVALID_PAYLOAD",
    },
    {
      name: "draft_team with a duplicate",
      from: building,
      actor: "p1",
      action: { type: "draft_team", playerIds: ["p2", "p2"] },
      code: "INVALID_PAYLOAD",
    },
    {
      name: "propose_team outside team_building",
      from: game({ name: "role_reveal", confirmedIds: [] }),
      actor: "p1",
      action: { type: "propose_team", playerIds: ["p1", "p2"] },
      code: "NOT_ALLOWED",
    },
    {
      name: "propose_team by someone not leading",
      from: building,
      actor: "p3",
      action: { type: "propose_team", playerIds: ["p1", "p2"] },
      code: "NOT_ALLOWED",
    },
    {
      name: "propose_team too small",
      from: building,
      actor: "p1",
      action: { type: "propose_team", playerIds: ["p1"] },
      code: "INVALID_PAYLOAD",
    },
    {
      name: "propose_team too big",
      from: building,
      actor: "p1",
      action: { type: "propose_team", playerIds: ["p1", "p2", "p3"] },
      code: "INVALID_PAYLOAD",
    },
    {
      name: "propose_team with a duplicate",
      from: building,
      actor: "p1",
      action: { type: "propose_team", playerIds: ["p2", "p2"] },
      code: "INVALID_PAYLOAD",
    },
    {
      name: "propose_team with a stranger",
      from: building,
      actor: "p1",
      action: { type: "propose_team", playerIds: ["p1", "zz"] },
      code: "INVALID_PAYLOAD",
    },
    {
      name: "vote outside team_vote",
      from: building,
      actor: "p1",
      action: { type: "vote", vote: "approve" },
      code: "NOT_ALLOWED",
    },
    {
      name: "vote twice",
      from: voting,
      actor: "p2",
      action: { type: "vote", vote: "reject" },
      code: "NOT_ALLOWED",
    },
    {
      name: "play_card outside quest",
      from: voting,
      actor: "p1",
      action: { type: "play_card", card: "success" },
      code: "NOT_ALLOWED",
    },
    {
      name: "play_card by someone off the team",
      from: questing,
      actor: "p2",
      action: { type: "play_card", card: "success" },
      code: "NOT_ALLOWED",
    },
    {
      name: "play_card twice",
      from: questing,
      actor: "p4",
      action: { type: "play_card", card: "fail" },
      code: "NOT_ALLOWED",
    },
    {
      name: "a Good player plays Fail",
      from: questing,
      actor: "p1",
      action: { type: "play_card", card: "fail" },
      code: "NOT_ALLOWED",
    },
    {
      name: "any move after game over",
      from: game({
        name: "game_over",
        winner: "evil",
        reason: "five_rejections",
        assassinTargetId: null,
      }),
      actor: "p1",
      action: { type: "vote", vote: "approve" },
      code: "NOT_ALLOWED",
    },
    {
      name: "assassinate by Merlin",
      from: assassinating,
      actor: "p1",
      action: { type: "assassinate", targetId: "p2" },
      code: "NOT_ALLOWED",
    },
    {
      name: "assassinate by a Minion",
      from: assassinating,
      actor: "p5",
      action: { type: "assassinate", targetId: "p1" },
      code: "NOT_ALLOWED",
    },
    {
      name: "assassinate before the assassination",
      from: building,
      actor: "p4",
      action: { type: "assassinate", targetId: "p1" },
      code: "NOT_ALLOWED",
    },
    {
      name: "assassinate naming the Assassin",
      from: assassinating,
      actor: "p4",
      action: { type: "assassinate", targetId: "p4" },
      code: "INVALID_PAYLOAD",
    },
    {
      name: "assassinate naming an ally the Assassin knows",
      from: assassinating,
      actor: "p4",
      action: { type: "assassinate", targetId: "p5" },
      code: "INVALID_PAYLOAD",
    },
    {
      name: "assassinate naming someone not in the game",
      from: assassinating,
      actor: "p4",
      action: { type: "assassinate", targetId: "nobody" },
      code: "INVALID_PAYLOAD",
    },
    {
      name: "a second assassinate",
      from: game({
        name: "game_over",
        winner: "good",
        reason: "merlin_survived",
        assassinTargetId: "p2",
      }),
      actor: "p4",
      action: { type: "assassinate", targetId: "p1" },
      code: "NOT_ALLOWED",
    },
  ];

  it.each(cases)("$name", ({ from, actor, action, code }) => {
    const result = applyAction(deepFreeze(from), actor, action, NOW);

    expect(result).toMatchObject({ ok: false, error: { code } });
  });
});

describe("a short game end to end", () => {
  it("goes from role reveal to a vote record", () => {
    let s = game({ name: "role_reveal", confirmedIds: [] });

    for (const id of s.playerIds) {
      s = expectOk(applyAction(s, id, { type: "confirm_role" }, NOW));
    }

    s = expectOk(
      applyAction(
        s,
        leaderId(s),
        {
          type: "propose_team",
          playerIds: ["p2", "p3"],
        },
        NOW,
      ),
    );
    s = allVote(s, approveAll);

    expect(s.phase).toEqual({
      name: "quest",
      deadline: null,
      teamIds: ["p2", "p3"],
      cards: {},
    });
    expect(s.proposals).toHaveLength(1);
  });
});

function playSeeded(count: number, seed: number, lady: boolean) {
  const rng = seededRng(count * 100_000 + seed);
  const playerIds = Array.from({ length: count }, (_, i) => `s${seed}-p${i}`);
  let s = deepFreeze(
    startGame({ playerIds, settings: randomSettings(count, rng, lady) }, rng),
  );
  let steps = 0;
  let ladyPhases = 0;

  while (s.phase.name !== "game_over") {
    steps += 1;

    if (steps > 2000) {
      throw new Error(`seed ${seed} did not finish`);
    }

    const tried = anyMove(s, rng);
    const attempt = applyAction(s, tried.actor, tried.action, NOW);

    if (attempt.ok) {
      s = deepFreeze(attempt.state);
    } else {
      const { actor, action } = legalMove(s, rng);

      s = deepFreeze(expectOk(applyAction(s, actor, action, NOW)));
    }

    ladyPhases += s.phase.name === "lady" ? 1 : 0;
  }

  const ending = s.phase;

  if (ending.name !== "game_over") {
    throw new Error("unreachable: the loop runs to game over");
  }

  return { s, ladyPhases, ending };
}

describe("seeded random games", () => {
  const GAMES = 1000;

  for (let count = MIN_PLAYERS; count <= MAX_PLAYERS; count += 1) {
    it(`${GAMES} games with ${count} players all end in game over`, () => {
      const reasons: Record<WinReason, number> = {
        five_rejections: 0,
        three_quests_failed: 0,
        merlin_assassinated: 0,
        merlin_survived: 0,
      };

      for (let seed = 0; seed < GAMES; seed += 1) {
        const lady = seed % 2 === 1;
        const { s, ladyPhases, ending } = playSeeded(count, seed, lady);

        const uses = s.lady?.pastHolderIds.length ?? 0;

        expect(s.lady === null).toBe(!lady);
        expect(uses).toBe(ladyPhases);
        expect(uses).toBeLessThanOrEqual(3);
        expect(uses).toBeLessThanOrEqual(Math.max(0, s.quests.length - 1));

        reasons[ending.reason] += 1;
        // oxlint-disable-next-line unicorn/prefer-structured-clone -- proves the state survives JSON
        expect(JSON.parse(JSON.stringify(s))).toEqual(s);
        expect(s.quests.length).toBeLessThanOrEqual(5);
      }

      expect(Object.values(reasons).reduce((a, b) => a + b)).toBe(GAMES);
      expect(reasons.merlin_assassinated).toBeGreaterThan(0);
      expect(reasons.merlin_survived).toBeGreaterThan(0);
    });
  }

  it("with the rule on, uses the Lady one to three times, and each count occurs", () => {
    const uses: Array<number> = [];

    for (let count = MIN_PLAYERS; count <= MAX_PLAYERS; count += 1) {
      for (let seed = 0; seed < 100; seed += 1) {
        const { s } = playSeeded(count, 50_000 + seed, true);
        const n = s.lady?.pastHolderIds.length ?? 0;

        uses[n] = (uses[n] ?? 0) + 1;
      }
    }

    expect(uses.length).toBeLessThanOrEqual(4);
    expect([uses[1], uses[2], uses[3]].every((n) => (n ?? 0) > 0)).toBe(true);
  });

  it("reaches each of the four endings", () => {
    const seen: Partial<Record<WinReason, number>> = {};

    for (let count = MIN_PLAYERS; count <= MAX_PLAYERS; count += 1) {
      for (let seed = 0; seed < 300; seed += 1) {
        const { ending } = playSeeded(count, 70_000 + seed, seed % 2 === 1);

        seen[ending.reason] = (seen[ending.reason] ?? 0) + 1;
      }
    }

    expect(Object.keys(seen).toSorted()).toEqual([
      "five_rejections",
      "merlin_assassinated",
      "merlin_survived",
      "three_quests_failed",
    ]);
    expect(Object.values(seen).every((n) => n > 0)).toBe(true);
  });
});

function leaderAt(count: number, leaderIndex: number): Rng {
  let draws = 0;

  return {
    int: () => {
      draws += 1;

      return draws > count ? leaderIndex : 0;
    },
  };
}

const seats = (count: number) =>
  Array.from({ length: count }, (_, i) => `p${i + 1}`);

describe("the Lady of the Lake", () => {
  it.each([
    [5, 0, "p5"],
    [5, 2, "p2"],
    [7, 6, "p6"],
    [10, 4, "p4"],
  ])(
    "%i players, first leader at seat index %i: %s holds her first",
    (count, leader, holder) => {
      const s = startGame(
        {
          playerIds: seats(count),
          settings: { optionalRoles: [], ladyOfTheLake: true, turnTimer: null },
        },
        leaderAt(count, leader),
      );

      expect(s.leaderIndex).toBe(leader);
      expect(s.lady).toEqual({ holderId: holder, pastHolderIds: [] });
      expect(s.ladyResults).toEqual({});
    },
  );

  it("is not in a game with the rule off", () => {
    const s = startGame(
      { playerIds: seats(5), settings: NO_OPTIONS },
      leaderAt(5, 0),
    );

    expect(s.lady).toBeNull();
  });

  const withLady = (phase: Phase, over: Partial<GameState> = {}) =>
    game(phase, {
      settings: { optionalRoles: [], ladyOfTheLake: true, turnTimer: null },
      lady: { holderId: "p5", pastHolderIds: [] },
      ...over,
    });

  const success = { failCount: 0, outcome: "success" } as const;
  const fail = { failCount: 1, outcome: "fail" } as const;

  function lastCard(
    done: Array<typeof success | typeof fail>,
    card: "success" | "fail",
    lady = true,
  ) {
    const from = (lady ? withLady : game)(
      {
        name: "quest",
        deadline: null,
        teamIds: ["p4", "p2"],
        cards: { p2: "success" },
      },
      {
        questIndex: done.length,
        quests: done.map((q) => ({ team: ["p1", "p2"], ...q })),
      },
    );

    return expectOk(applyAction(from, "p4", { type: "play_card", card }, NOW));
  }

  it.each<
    [string, Array<typeof success | typeof fail>, "success" | "fail", string]
  >([
    ["after the 1st quest: no", [], "success", "team_building"],
    ["after the 2nd quest", [success], "fail", "lady"],
    ["after the 3rd quest", [success, fail], "success", "lady"],
    ["after the 4th quest", [success, fail, fail], "success", "lady"],
    [
      "after a 3rd failure, which ends the game: no",
      [fail, success, fail],
      "fail",
      "game_over",
    ],
    [
      "after a 3rd success, which goes to the assassination: no",
      [success, fail, success],
      "success",
      "assassination",
    ],
  ])("timing: %s", (_, done, card, phase) => {
    expect(lastCard(done, card).phase.name).toBe(phase);
  });

  it("timing: never with the rule off", () => {
    expect(lastCard([success], "fail", false).phase.name).toBe("team_building");
  });

  it("goes to the next quest: the index moves on before she examines", () => {
    expect(lastCard([success], "fail").questIndex).toBe(2);
  });

  it.each([
    ["a Servant: Good", "p2", "good"],
    ["Merlin: Good", "p1", "good"],
    ["the Assassin: Evil", "p4", "evil"],
  ] as const)(
    "examining %s gives the holder the alignment and passes her on",
    (_, target, alignment) => {
      const s = expectOk(
        applyAction(
          withLady({ name: "lady", deadline: null }),
          "p5",
          {
            type: "lady_examine",
            targetId: target,
          },
          NOW,
        ),
      );

      expect(s.ladyResults).toEqual({ p5: [{ playerId: target, alignment }] });
      expect(s.lady).toEqual({ holderId: target, pastHolderIds: ["p5"] });
      expect(s.phase).toEqual({
        name: "team_building",
        deadline: null,
        draftIds: [],
      });
      expect(JSON.stringify(s.ladyResults)).not.toMatch(
        /merlin|assassin|servant/,
      );
    },
  );

  it("shows Oberon as Evil", () => {
    const s = expectOk(
      applyAction(
        withLady(
          { name: "lady", deadline: null },
          {
            roles: {
              p1: "merlin",
              p2: "servant",
              p3: "oberon",
              p4: "assassin",
              p5: "servant",
            },
          },
        ),
        "p5",
        { type: "lady_examine", targetId: "p3" },
        NOW,
      ),
    );

    expect(s.ladyResults.p5).toEqual([{ playerId: "p3", alignment: "evil" }]);
  });

  it("is used three times at most: after quests 2, 3 and 4, by a new holder each time", () => {
    let s = withLady(
      {
        name: "quest",
        deadline: null,
        teamIds: ["p4", "p2"],
        cards: { p2: "success" },
      },
      { quests: [] },
    );
    const holders: Array<string> = [];

    for (const [i, card] of (
      ["success", "fail", "success", "fail", "success"] as const
    ).entries()) {
      s = expectOk(applyAction(s, "p4", { type: "play_card", card }, NOW));

      if (s.phase.name === "lady") {
        const holder = s.lady?.holderId ?? "";
        const [target] = ladyEligibleOf(s);

        holders.push(holder);
        s = expectOk(
          applyAction(
            s,
            holder,
            {
              type: "lady_examine",
              targetId: target ?? "",
            },
            NOW,
          ),
        );
      }

      if (i < 4) {
        s = {
          ...s,
          phase: {
            name: "quest",
            deadline: null,
            teamIds: ["p4", "p2"],
            cards: { p2: "success" },
          },
        };
      }
    }

    expect(s.phase.name).toBe("assassination");
    expect(holders).toHaveLength(3);
    expect(new Set(holders).size).toBe(3);
    expect(s.lady?.pastHolderIds).toEqual(holders);
    expect(Object.values(s.ladyResults).flat()).toHaveLength(3);
  });

  const second = withLady(
    { name: "team_building", deadline: null, draftIds: [] },
    { lady: { holderId: "p2", pastHolderIds: ["p5"] } },
  );

  it.each<[string, GameState, PlayerId, PlayerId, ErrorCode]>([
    [
      "a player who does not hold her",
      withLady({ name: "lady", deadline: null }),
      "p1",
      "p2",
      "NOT_ALLOWED",
    ],
    [
      "the wrong phase",
      withLady({ name: "team_building", deadline: null, draftIds: [] }),
      "p5",
      "p2",
      "NOT_ALLOWED",
    ],
    [
      "the holder examining themselves",
      withLady({ name: "lady", deadline: null }),
      "p5",
      "p5",
      "INVALID_PAYLOAD",
    ],
    [
      "a past holder",
      withLady(
        { name: "lady", deadline: null },
        { lady: { holderId: "p2", pastHolderIds: ["p5"] } },
      ),
      "p2",
      "p5",
      "INVALID_PAYLOAD",
    ],
    [
      "someone not in the game",
      withLady({ name: "lady", deadline: null }),
      "p5",
      "nobody",
      "INVALID_PAYLOAD",
    ],
    [
      "a second examine, after the first passed her on",
      second,
      "p5",
      "p3",
      "NOT_ALLOWED",
    ],
    [
      "the new holder, before the next Lady phase",
      second,
      "p2",
      "p3",
      "NOT_ALLOWED",
    ],
    [
      "the rule off",
      game({ name: "team_building", deadline: null, draftIds: [] }),
      "p1",
      "p2",
      "NOT_ALLOWED",
    ],
  ])("refuses %s", (_, from, actor, target, code) => {
    const result = applyAction(
      deepFreeze(from),
      actor,
      {
        type: "lady_examine",
        targetId: target,
      },
      NOW,
    );

    expect(result).toMatchObject({ ok: false, error: { code } });
  });

  it("offers everyone but the holder and past holders, in seat order", () => {
    expect(
      ladyEligibleOf(
        withLady(
          { name: "lady", deadline: null },
          { lady: { holderId: "p2", pastHolderIds: ["p5", "p4"] } },
        ),
      ),
    ).toEqual(["p1", "p3"]);
  });
});

describe("the turn timer (issue 143)", () => {
  const TIMED: GameSettings = { ...NO_OPTIONS, turnTimer: 30 };
  const DEADLINE = NOW + 30_000;
  const GRACE = REVEAL_GRACE_MS;

  function timed(phase: Phase, over: Partial<GameState> = {}): GameState {
    return game(phase, { settings: TIMED, ...over });
  }

  it("opens no deadline when the timer is off", () => {
    const s = expectOk(
      applyAction(
        game({ name: "role_reveal", confirmedIds: ["p1", "p2", "p3", "p4"] }),
        "p5",
        { type: "confirm_role" },
        NOW,
      ),
    );

    expect(s.phase).toEqual({
      name: "team_building",
      draftIds: [],
      deadline: null,
    });
    expect(turnDeadline(s)).toBeNull();
    expect(expireTurn(s, NOW + 10_000_000, seededRng(1))).toBe(s);
  });

  it("gives the leader the timer after the roles, keeps it on a draft and restarts it for the vote", () => {
    const building = expectOk(
      applyAction(
        timed({
          name: "role_reveal",
          confirmedIds: ["p1", "p2", "p3", "p4"],
        }),
        "p5",
        { type: "confirm_role" },
        NOW,
      ),
    );

    expect(turnDeadline(building)).toBe(DEADLINE);

    const drafted = expectOk(
      applyAction(
        building,
        "p1",
        { type: "draft_team", playerIds: ["p2"] },
        NOW + 1000,
      ),
    );

    expect(turnDeadline(drafted)).toBe(DEADLINE);

    const voting = expectOk(
      applyAction(
        drafted,
        "p1",
        { type: "propose_team", playerIds: ["p1", "p2"] },
        NOW + 2000,
      ),
    );

    expect(turnDeadline(voting)).toBe(NOW + 2000 + 30_000);
  });

  it("gives 8 seconds of grace after a vote reveal and after a quest reveal @6-check-5", () => {
    expect(REVEAL_GRACE_MS).toBe(8000);

    const afterVote = allVote(
      timed({
        name: "team_vote",
        teamIds: ["p1", "p2"],
        votes: {},
        deadline: DEADLINE,
      }),
      {
        p1: "approve",
        p2: "approve",
        p3: "approve",
        p4: "reject",
        p5: "reject",
      },
    );

    expect(turnDeadline(afterVote)).toBe(NOW + 8000 + 30_000);

    const afterQuest = expectOk(
      applyAction(
        timed(
          {
            name: "quest",
            teamIds: ["p1", "p4"],
            cards: { p1: "success" },
            deadline: DEADLINE,
          },
          { leaderIndex: 1 },
        ),
        "p4",
        { type: "play_card", card: "success" },
        NOW,
      ),
    );

    expect(turnDeadline(afterQuest)).toBe(NOW + 8000 + 30_000);
  });

  it("adds reveal grace to the phase after a vote or a quest, not after the roles @6-check-5", () => {
    const voting = timed({
      name: "team_vote",
      teamIds: ["p1", "p2"],
      votes: {},
      deadline: DEADLINE,
    });
    const questing = allVote(voting, {
      p1: "approve",
      p2: "approve",
      p3: "approve",
      p4: "reject",
      p5: "reject",
    });

    expect(questing.phase.name).toBe("quest");
    expect(turnDeadline(questing)).toBe(NOW + GRACE + 30_000);

    const rejected = allVote(voting, {
      p1: "reject",
      p2: "reject",
      p3: "reject",
      p4: "approve",
      p5: "approve",
    });

    expect(rejected.phase.name).toBe("team_building");
    expect(turnDeadline(rejected)).toBe(NOW + GRACE + 30_000);

    const afterQuest = expectOk(
      applyAction(
        timed(
          {
            name: "quest",
            teamIds: ["p1", "p4"],
            cards: { p1: "success" },
            deadline: DEADLINE,
          },
          { leaderIndex: 1 },
        ),
        "p4",
        { type: "play_card", card: "success" },
        NOW,
      ),
    );

    expect(afterQuest.phase.name).toBe("team_building");
    expect(turnDeadline(afterQuest)).toBe(NOW + GRACE + 30_000);
  });

  it("does nothing before the deadline or in an untimed phase", () => {
    const voting = timed({
      name: "team_vote",
      teamIds: ["p1", "p2"],
      votes: {},
      deadline: DEADLINE,
    });

    expect(expireTurn(voting, DEADLINE - 1, seededRng(1))).toBe(voting);

    for (const phase of [
      { name: "lady", deadline: null },
      { name: "assassination" },
      { name: "role_reveal", confirmedIds: [] },
    ] satisfies Array<Phase>) {
      const untimed = timed(phase);

      expect(expireTurn(untimed, DEADLINE * 2, seededRng(1))).toBe(untimed);
    }
  });

  it("counts missing votes as Approve, then reveals the vote as usual", () => {
    const s = expireTurn(
      timed({
        name: "team_vote",
        teamIds: ["p1", "p2"],
        votes: { p1: "reject", p2: "reject" },
        deadline: DEADLINE,
      }),
      DEADLINE,
      seededRng(1),
    );

    expect(s.proposals).toEqual([
      {
        questIndex: 0,
        leaderId: "p1",
        team: ["p1", "p2"],
        votes: {
          p1: "reject",
          p2: "reject",
          p3: "approve",
          p4: "approve",
          p5: "approve",
        },
        approved: true,
      },
    ]);
    expect(s.timeouts).toEqual([
      { kind: "vote", questIndex: 0, playerIds: ["p3", "p4", "p5"] },
    ]);
    expect(s.phase).toMatchObject({
      name: "quest",
      deadline: DEADLINE + GRACE + 30_000,
    });
  });

  it("counts missing quest cards as Success and logs no player", () => {
    const s = expireTurn(
      timed({
        name: "quest",
        teamIds: ["p1", "p4"],
        cards: { p4: "fail" },
        deadline: DEADLINE,
      }),
      DEADLINE,
      seededRng(1),
    );

    expect(s.quests).toEqual([
      { team: ["p1", "p4"], failCount: 1, outcome: "fail" },
    ]);
    expect(s.timeouts).toEqual([{ kind: "quest", questIndex: 0 }]);
    expect(JSON.stringify(s.timeouts)).not.toMatch(/p\d/);
    expect(turnDeadline(s)).toBe(DEADLINE + GRACE + 30_000);
  });

  it("succeeds a quest where nobody played", () => {
    const s = expireTurn(
      timed({
        name: "quest",
        teamIds: ["p1", "p4"],
        cards: {},
        deadline: DEADLINE,
      }),
      DEADLINE,
      seededRng(1),
    );

    expect(s.quests[0]).toMatchObject({ failCount: 0, outcome: "success" });
  });

  it("passes a slow leader's lead on as one rejection, with no grace @6-check-5", () => {
    const s = expireTurn(
      timed(
        { name: "team_building", draftIds: ["p2"], deadline: DEADLINE },
        { leaderIndex: 4, rejections: 2, questIndex: 1 },
      ),
      DEADLINE,
      seededRng(1),
    );

    expect(leaderId(s)).toBe("p1");
    expect(s.rejections).toBe(3);
    expect(s.proposals).toEqual([]);
    expect(s.timeouts).toEqual([
      { kind: "lead", questIndex: 1, fromId: "p5", toId: "p1" },
    ]);
    expect(s.phase).toEqual({
      name: "team_building",
      draftIds: [],
      deadline: DEADLINE + 30_000,
    });
  });

  it("ends the game for Evil when a timed-out lead is the fifth rejection", () => {
    const s = expireTurn(
      timed(
        { name: "team_building", draftIds: [], deadline: DEADLINE },
        { rejections: 4 },
      ),
      DEADLINE,
      seededRng(1),
    );

    expect(s.rejections).toBe(5);
    expect(s.phase).toEqual({
      name: "game_over",
      winner: "evil",
      reason: "five_rejections",
      assassinTargetId: null,
    });
  });

  describe("the Lady's turn", () => {
    const LADY_TIMED: GameSettings = {
      optionalRoles: [],
      ladyOfTheLake: true,
      turnTimer: 30,
    };

    function ladyTimed(over: Partial<GameState> = {}): GameState {
      return timed(
        { name: "lady", deadline: DEADLINE },
        {
          settings: LADY_TIMED,
          questIndex: 2,
          quests: [
            { team: ["p1", "p2"], failCount: 0, outcome: "success" },
            { team: ["p1", "p2"], failCount: 1, outcome: "fail" },
          ],
          lady: { holderId: "p5", pastHolderIds: ["p3"] },
          ...over,
        },
      );
    }

    it("opens with a deadline and reveal grace after the second quest", () => {
      const s = expectOk(
        applyAction(
          timed(
            {
              name: "quest",
              teamIds: ["p4", "p2"],
              cards: { p2: "success" },
              deadline: DEADLINE,
            },
            {
              settings: LADY_TIMED,
              questIndex: 1,
              quests: [
                { team: ["p1", "p2"], failCount: 0, outcome: "success" },
              ],
              lady: { holderId: "p5", pastHolderIds: [] },
            },
          ),
          "p4",
          { type: "play_card", card: "success" },
          NOW,
        ),
      );

      expect(s.phase).toEqual({
        name: "lady",
        deadline: NOW + GRACE + 30_000,
      });
    });

    it("opens with no deadline when the timer is off", () => {
      const s = expectOk(
        applyAction(
          withLadyOff(),
          "p4",
          { type: "play_card", card: "success" },
          NOW,
        ),
      );

      expect(s.phase).toEqual({ name: "lady", deadline: null });
    });

    function withLadyOff(): GameState {
      return game(
        {
          name: "quest",
          teamIds: ["p4", "p2"],
          cards: { p2: "success" },
          deadline: null,
        },
        {
          settings: { ...LADY_TIMED, turnTimer: null },
          questIndex: 1,
          quests: [{ team: ["p1", "p2"], failCount: 0, outcome: "success" }],
          lady: { holderId: "p5", pastHolderIds: [] },
        },
      );
    }

    it("does nothing before the deadline", () => {
      const s = ladyTimed();

      expect(expireTurn(s, DEADLINE - 1, seededRng(1))).toBe(s);
    });

    it("examines a random eligible player when the holder runs out of time", () => {
      const seen = new Set<string>();

      for (let seed = 0; seed < 40; seed += 1) {
        const s = expireTurn(ladyTimed(), DEADLINE, seededRng(seed));
        const [result] = s.ladyResults.p5 ?? [];

        if (!result) {
          throw new Error("no Lady result");
        }

        seen.add(result.playerId);
        expect(["p1", "p2", "p4"]).toContain(result.playerId);
        expect(result.alignment).toBe(
          ROLES[s.roles[result.playerId] ?? "servant"].alignment,
        );
        expect(s.lady).toEqual({
          holderId: result.playerId,
          pastHolderIds: ["p3", "p5"],
        });
        expect(s.timeouts).toEqual([
          { kind: "lady", questIndex: 2, fromId: "p5", toId: result.playerId },
        ]);
        expect(s.phase).toEqual({
          name: "team_building",
          draftIds: [],
          deadline: DEADLINE + 30_000,
        });
      }

      expect([...seen].sort()).toEqual(["p1", "p2", "p4"]);
    });

    it("gives the same pick for the same seed", () => {
      expect(expireTurn(ladyTimed(), DEADLINE, seededRng(7))).toEqual(
        expireTurn(ladyTimed(), DEADLINE, seededRng(7)),
      );
    });

    it("still takes the holder's own pick before the alarm runs", () => {
      const s = expectOk(
        applyAction(
          ladyTimed(),
          "p5",
          { type: "lady_examine", targetId: "p1" },
          DEADLINE + 10,
        ),
      );

      expect(s.ladyResults.p5).toEqual([{ playerId: "p1", alignment: "good" }]);
      expect(s.timeouts).toEqual([]);
    });
  });
});
