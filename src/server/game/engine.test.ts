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
import { applyAction, leaderId, startGame, type ActionResult } from "./engine";
import { anyMove, legalMove, randomSettings } from "./random-play";
import { seededRng } from "./rng";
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
    {
      name: "lady_examine (Phase 5)",
      from: building,
      actor: "p1",
      action: { type: "lady_examine", targetId: "p2" },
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

describe("seeded random games", () => {
  const GAMES = 1000;
  // Endings over every player count, filled in by the tests above the last.
  const seen: Record<string, number> = {};

  for (let count = MIN_PLAYERS; count <= MAX_PLAYERS; count += 1) {
    it(`${GAMES} games with ${count} players all end in game over`, () => {
      const reasons: Record<WinReason, number> = {
        five_rejections: 0,
        three_quests_failed: 0,
        merlin_assassinated: 0,
        merlin_survived: 0,
      };

      for (let seed = 0; seed < GAMES; seed += 1) {
        const rng = seededRng(count * 100_000 + seed);
        const playerIds = Array.from(
          { length: count },
          (_, i) => `s${seed}-p${i}`,
        );
        let s = deepFreeze(
          startGame({ playerIds, settings: randomSettings(count, rng) }, rng),
        );
        let steps = 0;

        while (s.phase.name !== "game_over") {
          steps += 1;

          if (steps > 2000) {
            throw new Error(`seed ${seed} did not finish`);
          }

          const tried = anyMove(s, rng);
          const attempt = applyAction(s, tried.actor, tried.action);

          if (attempt.ok) {
            s = deepFreeze(attempt.state);
            continue;
          }

          const { actor, action } = legalMove(s, rng);

          s = deepFreeze(expectOk(applyAction(s, actor, action)));
        }

        reasons[s.phase.reason] += 1;
        // oxlint-disable-next-line unicorn/prefer-structured-clone -- proves the state survives JSON
        expect(JSON.parse(JSON.stringify(s))).toEqual(s);
        expect(s.quests.length).toBeLessThanOrEqual(5);
      }

      // Every game ended, and both assassination endings came up. Five
      // rejections in a row is rare with many random voters, so the four
      // endings are checked across every player count below.
      expect(Object.values(reasons).reduce((a, b) => a + b)).toBe(GAMES);
      expect(reasons.merlin_assassinated).toBeGreaterThan(0);
      expect(reasons.merlin_survived).toBeGreaterThan(0);

      for (const [reason, n] of Object.entries(reasons)) {
        seen[reason] = (seen[reason] ?? 0) + n;
      }
    });
  }

  it("reaches each of the four endings", () => {
    expect(Object.keys(seen).toSorted()).toEqual([
      "five_rejections",
      "merlin_assassinated",
      "merlin_survived",
      "three_quests_failed",
    ]);
    expect(Object.values(seen).every((n) => n > 0)).toBe(true);
  });
});
