import { describe, expect, it } from "vitest";
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  QUEST_TEAM_SIZES,
  TEAM_BALANCE,
  isPlayerCount,
} from "@/shared/constants";
import type { ErrorCode, GameAction } from "@/shared/protocol";
import { ROLES } from "@/shared/roles";
import type { GameSettings, PlayerId, WinReason } from "@/shared/views";
import {
  applyAction,
  ladyEligible as ladyEligibleOf,
  leaderId,
  startGame,
  type ActionResult,
} from "./engine";
import { anyMove, legalMove, randomSettings } from "./random-play";
import { seededRng } from "./rng";
import type { Rng } from "./rng";
import type { GameState, Phase } from "./state";

const NO_OPTIONS: GameSettings = { optionalRoles: [], ladyOfTheLake: false };

/** A frozen copy all the way down, so any write to it throws. */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }

    Object.freeze(value);
  }

  return value;
}

/**
 * Five seats p1 to p5. p1 Merlin, p2 and p3 servants, p4 Assassin, p5 Minion.
 * p1 leads quest 1 (team of 2).
 */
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
    ...over,
  });
}

function expectOk(result: ActionResult): GameState {
  if (!result.ok) {
    throw new Error(`refused: ${result.error.code} ${result.error.message}`);
  }

  return result.state;
}

/** Each listed player casts their vote, in order. */
function allVote(
  state: GameState,
  votes: Record<PlayerId, "approve" | "reject">,
): GameState {
  let s = state;

  for (const [id, vote] of Object.entries(votes)) {
    s = expectOk(applyAction(s, id, { type: "vote", vote }));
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
      expected: { phase: { name: "team_building", draftIds: [] } },
    },
    {
      name: "draft_team shows the leader's draft",
      from: game({ name: "team_building", draftIds: [] }),
      actor: "p1",
      action: { type: "draft_team", playerIds: ["p3"] },
      expected: { phase: { name: "team_building", draftIds: ["p3"] } },
    },
    {
      name: "draft_team may clear the draft",
      from: game({ name: "team_building", draftIds: ["p3", "p4"] }),
      actor: "p1",
      action: { type: "draft_team", playerIds: [] },
      expected: { phase: { name: "team_building", draftIds: [] } },
    },
    {
      name: "propose_team opens the vote (the leader may include themselves)",
      from: game({ name: "team_building", draftIds: [] }),
      actor: "p1",
      action: { type: "propose_team", playerIds: ["p1", "p4"] },
      expected: {
        phase: { name: "team_vote", teamIds: ["p1", "p4"], votes: {} },
      },
    },
    {
      name: "a vote is stored until every vote is in",
      from: game({
        name: "team_vote",
        teamIds: ["p1", "p2"],
        votes: { p2: "reject" },
      }),
      actor: "p3",
      action: { type: "vote", vote: "approve" },
      expected: {
        phase: {
          name: "team_vote",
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
        phase: { name: "quest", teamIds: ["p1", "p2"], cards: {} },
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
        phase: { name: "team_building", draftIds: [] },
      },
    },
    {
      name: "a tie rejects (six players, three each)",
      from: {
        ...game({
          name: "team_vote",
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
        phase: { name: "team_building", draftIds: [] },
      },
    },
    {
      name: "the fifth rejection in a row ends the game for Evil",
      from: game(
        {
          name: "team_vote",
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
      from: game({ name: "quest", teamIds: ["p1", "p4"], cards: {} }),
      actor: "p4",
      action: { type: "play_card", card: "fail" },
      expected: {
        phase: { name: "quest", teamIds: ["p1", "p4"], cards: { p4: "fail" } },
      },
    },
    {
      name: "the last card of a clean quest: success, next quest, cards gone",
      from: game(
        { name: "quest", teamIds: ["p1", "p4"], cards: { p4: "success" } },
        { leaderIndex: 1 },
      ),
      actor: "p1",
      action: { type: "play_card", card: "success" },
      expected: {
        questIndex: 1,
        leaderIndex: 1,
        quests: [{ team: ["p1", "p4"], failCount: 0, outcome: "success" }],
        phase: { name: "team_building", draftIds: [] },
      },
    },
    {
      name: "one Fail fails a quest and only the count is kept",
      from: game({
        name: "quest",
        teamIds: ["p1", "p4"],
        cards: { p1: "success" },
      }),
      actor: "p4",
      action: { type: "play_card", card: "fail" },
      expected: {
        quests: [{ team: ["p1", "p4"], failCount: 1, outcome: "fail" }],
        phase: { name: "team_building", draftIds: [] },
      },
    },
    {
      name: "the third failed quest ends the game for Evil",
      from: game(
        { name: "quest", teamIds: ["p4", "p5"], cards: { p5: "success" } },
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
        { name: "quest", teamIds: ["p1", "p2"], cards: { p1: "success" } },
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
    const state = expectOk(applyAction(deepFreeze(from), actor, action));

    // Each listed field exactly (no stray keys such as leftover cards).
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
        ...game({ name: "quest", teamIds: team, cards: {} }),
        playerIds,
        roles,
        questIndex,
      };

      for (const [i, id] of team.entries()) {
        state = expectOk(
          applyAction(state, id, {
            type: "play_card",
            card: i < fails ? "fail" : "success",
          }),
        );
      }

      expect(state.quests.at(-1)).toEqual({ team, failCount: fails, outcome });
    },
  );
});

/** Three successful quests and one failed: the assassination is next. */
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
        { name: "quest", teamIds: ["p4", "p5"], cards: { p5: "fail" } },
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
    const state = expectOk(applyAction(from, actor, action));

    expect(state.phase).toEqual(ending);
    // Nothing else is lost on the way: the roles stay for the reveal.
    expect(state.roles).toEqual(from.roles);
    expect(state.playerIds).toEqual(from.playerIds);
  });
});

describe("applyAction refusals", () => {
  const building = game({ name: "team_building", draftIds: [] });
  const assassinating = game({ name: "assassination" });
  const voting = game({
    name: "team_vote",
    teamIds: ["p1", "p4"],
    votes: { p2: "approve" },
  });
  const questing = game({
    name: "quest",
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
    const result = applyAction(deepFreeze(from), actor, action);

    expect(result).toMatchObject({ ok: false, error: { code } });
  });
});

describe("a short game end to end", () => {
  it("goes from role reveal to a vote record", () => {
    let s = game({ name: "role_reveal", confirmedIds: [] });

    for (const id of s.playerIds) {
      s = expectOk(applyAction(s, id, { type: "confirm_role" }));
    }

    s = expectOk(
      applyAction(s, leaderId(s), {
        type: "propose_team",
        playerIds: ["p2", "p3"],
      }),
    );
    s = allVote(s, approveAll);

    expect(s.phase).toEqual({
      name: "quest",
      teamIds: ["p2", "p3"],
      cards: {},
    });
    expect(s.proposals).toHaveLength(1);
  });
});

/**
 * One seeded game played to game over: a random move by anyone (often
 * refused, which must change nothing), else a legal one. Also counts the
 * Lady of the Lake phases it went through.
 */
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
    const attempt = applyAction(s, tried.actor, tried.action);

    if (attempt.ok) {
      s = deepFreeze(attempt.state);
    } else {
      const { actor, action } = legalMove(s, rng);

      s = deepFreeze(expectOk(applyAction(s, actor, action)));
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
        // The Lady of the Lake on in every other game.
        const lady = seed % 2 === 1;
        const { s, ladyPhases, ending } = playSeeded(count, seed, lady);

        // The Lady: never without the rule, at most three uses, and every use
        // after the 2nd, 3rd or 4th quest that did not end the game.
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

      // Every game ended, and both assassination endings came up. Five
      // rejections in a row is rare with many random voters, so the four
      // endings are checked across every player count in their own test.
      expect(Object.values(reasons).reduce((a, b) => a + b)).toBe(GAMES);
      expect(reasons.merlin_assassinated).toBeGreaterThan(0);
      expect(reasons.merlin_survived).toBeGreaterThan(0);
    });
  }

  it("with the rule on, uses the Lady one to three times, and each count occurs", () => {
    // Its own games, so it passes when run alone. Zero uses with the rule
    // on needs five rejections before the second quest, which is rare; a
    // game with the rule off never uses her (checked above).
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
    // Its own games, so it passes when run alone.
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

/**
 * An `Rng` that gives 0 for the role shuffle (one draw per seat), then
 * `leaderIndex` for the first leader.
 */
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
          settings: { optionalRoles: [], ladyOfTheLake: true },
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

  /** p1 Merlin leads; p5 (the Minion, to p1's right) holds the Lady. */
  const withLady = (phase: Phase, over: Partial<GameState> = {}) =>
    game(phase, {
      settings: { optionalRoles: [], ladyOfTheLake: true },
      lady: { holderId: "p5", pastHolderIds: [] },
      ...over,
    });

  const success = { failCount: 0, outcome: "success" } as const;
  const fail = { failCount: 1, outcome: "fail" } as const;

  /** The last card of a quest, after `done` earlier quests. */
  function lastCard(
    done: Array<typeof success | typeof fail>,
    card: "success" | "fail",
    lady = true,
  ) {
    const from = (lady ? withLady : game)(
      { name: "quest", teamIds: ["p4", "p2"], cards: { p2: "success" } },
      {
        questIndex: done.length,
        quests: done.map((q) => ({ team: ["p1", "p2"], ...q })),
      },
    );

    return expectOk(applyAction(from, "p4", { type: "play_card", card }));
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
        applyAction(withLady({ name: "lady" }), "p5", {
          type: "lady_examine",
          targetId: target,
        }),
      );

      expect(s.ladyResults).toEqual({ p5: [{ playerId: target, alignment }] });
      expect(s.lady).toEqual({ holderId: target, pastHolderIds: ["p5"] });
      expect(s.phase).toEqual({ name: "team_building", draftIds: [] });
      // Nothing about roles is written down.
      expect(JSON.stringify(s.ladyResults)).not.toMatch(
        /merlin|assassin|servant/,
      );
    },
  );

  it("shows Oberon as Evil", () => {
    const s = expectOk(
      applyAction(
        withLady(
          { name: "lady" },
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
      ),
    );

    expect(s.ladyResults.p5).toEqual([{ playerId: "p3", alignment: "evil" }]);
  });

  it("is used three times at most: after quests 2, 3 and 4, by a new holder each time", () => {
    let s = withLady(
      { name: "quest", teamIds: ["p4", "p2"], cards: { p2: "success" } },
      { quests: [] },
    );
    const holders: Array<string> = [];

    // Five quests that alternate so the game runs to the fifth.
    for (const [i, card] of (
      ["success", "fail", "success", "fail", "success"] as const
    ).entries()) {
      s = expectOk(applyAction(s, "p4", { type: "play_card", card }));

      if (s.phase.name === "lady") {
        const holder = s.lady?.holderId ?? "";
        const [target] = ladyEligibleOf(s);

        holders.push(holder);
        s = expectOk(
          applyAction(s, holder, {
            type: "lady_examine",
            targetId: target ?? "",
          }),
        );
      }

      if (i < 4) {
        s = {
          ...s,
          phase: {
            name: "quest",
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
    { name: "team_building", draftIds: [] },
    { lady: { holderId: "p2", pastHolderIds: ["p5"] } },
  );

  it.each<[string, GameState, PlayerId, PlayerId, ErrorCode]>([
    [
      "a player who does not hold her",
      withLady({ name: "lady" }),
      "p1",
      "p2",
      "NOT_ALLOWED",
    ],
    [
      "the wrong phase",
      withLady({ name: "team_building", draftIds: [] }),
      "p5",
      "p2",
      "NOT_ALLOWED",
    ],
    [
      "the holder examining themselves",
      withLady({ name: "lady" }),
      "p5",
      "p5",
      "INVALID_PAYLOAD",
    ],
    [
      "a past holder",
      withLady(
        { name: "lady" },
        { lady: { holderId: "p2", pastHolderIds: ["p5"] } },
      ),
      "p2",
      "p5",
      "INVALID_PAYLOAD",
    ],
    [
      "someone not in the game",
      withLady({ name: "lady" }),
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
      game({ name: "team_building", draftIds: [] }),
      "p1",
      "p2",
      "NOT_ALLOWED",
    ],
  ])("refuses %s", (_, from, actor, target, code) => {
    const result = applyAction(deepFreeze(from), actor, {
      type: "lady_examine",
      targetId: target,
    });

    expect(result).toMatchObject({ ok: false, error: { code } });
  });

  it("offers everyone but the holder and past holders, in seat order", () => {
    expect(
      ladyEligibleOf(
        withLady(
          { name: "lady" },
          { lady: { holderId: "p2", pastHolderIds: ["p5", "p4"] } },
        ),
      ),
    ).toEqual(["p1", "p3"]);
  });
});
