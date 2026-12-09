import { describe, expect, it } from "vitest";
import { PLAYER_IDS as ids, roleViews, tableViews } from "./table-fixtures";
import { ROLES } from "@/shared/roles";
import type { GameView, PhaseView } from "@/shared/views";
import {
  nextLeaderIds,
  turnLine,
  turnTitle,
  waitingIds,
  waitingLine,
} from "./game-words";

const base = roleViews.merlin;

function at(phase: PhaseView, overrides: Partial<GameView> = {}): GameView {
  return { ...base, ...overrides, phase };
}

const reveal = (confirmedIds: Array<string>, youConfirmed = false) =>
  at({ name: "role_reveal", confirmedIds, youConfirmed });

describe("the turn line", () => {
  it("names the leader and the next two seats clockwise", () => {
    const view = at(base.phase, { leaderId: ids.tobias });

    expect(nextLeaderIds(view)).toEqual([ids.isolde, ids.kay]);
    expect(turnLine(view)).toBe("Tobias leads. Next: Isolde, then Kay.");
  });

  it("wraps round the table and says you", () => {
    expect(turnLine(at(base.phase, { leaderId: ids.kay }))).toBe(
      "Kay leads. Next: Bram, then you.",
    );
    expect(turnLine(at(base.phase, { leaderId: ids.wren }))).toBe(
      "You lead. Next: Ansel, then Mira.",
    );
  });
});

describe("the waiting line", () => {
  it("lists who has not confirmed, in seat order, with away marked", () => {
    const view = at(
      { name: "role_reveal", confirmedIds: [], youConfirmed: false },
      {
        players: base.players.map((p) =>
          p.id === ids.mira ? { ...p, connected: false } : p,
        ),
      },
    );
    const waiting = waitingIds(view).filter(
      (id) => id === ids.kay || id === ids.mira,
    );

    expect(waitingLine(view, waiting)).toBe("Waiting for Mira (away) and Kay.");
  });

  it("leaves you out once you are done", () => {
    const everyoneBut = base.players
      .map((p) => p.id)
      .filter((id) => id !== ids.kay && id !== ids.wren);
    const view = reveal(everyoneBut);

    expect(waitingLine(view, waitingIds(view), { skipYou: true })).toBe(
      "Waiting for Kay.",
    );
    expect(waitingLine(view, waitingIds(view))).toBe(
      "Waiting for you and Kay.",
    );
  });

  it("follows each phase", () => {
    expect(waitingIds(tableViews.propose)).toEqual([
      tableViews.propose.leaderId,
    ]);
    const vote = tableViews.vote;

    if (vote.phase.name !== "team_vote") {
      throw new Error("not a vote");
    }

    const { votedIds } = vote.phase;

    expect(waitingIds(vote)).toEqual(
      vote.players.map((p) => p.id).filter((id) => !votedIds.includes(id)),
    );
    expect(
      waitingIds(
        at({
          name: "quest",
          teamIds: [ids.kay, ids.mira, ids.bram],
          playedIds: [ids.mira],
          playedCount: 1,
          onTeam: false,
          yourCard: null,
        }),
      ),
    ).toEqual([ids.kay, ids.bram]);
    expect(waitingIds(at({ name: "assassination" }))).toEqual([]);
  });
});

describe("the hidden tab's title", () => {
  it("asks for your role until you confirm", () => {
    expect(turnTitle(reveal([]))).toBe("Your role · Avalon");
    expect(turnTitle(reveal([ids.wren], true))).toBeNull();
  });

  it("names your turn in each step, and nothing on others' turns", () => {
    expect(
      turnTitle(
        at(
          { name: "team_building", teamSize: 3, draftIds: [] },
          { leaderId: ids.wren },
        ),
      ),
    ).toBe("Your team to choose · Avalon");
    expect(
      turnTitle(
        at(
          { name: "team_building", teamSize: 3, draftIds: [] },
          { leaderId: ids.kay },
        ),
      ),
    ).toBeNull();
    expect(
      turnTitle(
        at({ name: "team_vote", teamIds: [], votedIds: [], yourVote: null }),
      ),
    ).toBe("Your vote · Avalon");
    expect(
      turnTitle(
        at({
          name: "quest",
          teamIds: [ids.wren],
          playedIds: [],
          playedCount: 0,
          onTeam: true,
          yourCard: null,
        }),
      ),
    ).toBe("Your quest card · Avalon");
    expect(
      turnTitle(
        at({
          name: "quest",
          teamIds: [ids.wren],
          playedIds: [ids.wren],
          playedCount: 1,
          onTeam: true,
          yourCard: "success",
        }),
      ),
    ).toBeNull();
  });

  it("gives every phone the same title while the Lady looks", () => {
    for (const holderId of [ids.wren, ids.kay]) {
      expect(
        turnTitle(at({ name: "lady", holderId, eligibleIds: [ids.kay] })),
      ).toBe("The Lady of the Lake · Avalon");
    }
  });

  it("goes quiet once your vote is in, or when the quest is not yours", () => {
    expect(
      turnTitle(
        at({
          name: "team_vote",
          teamIds: [],
          votedIds: [ids.wren],
          yourVote: "approve",
        }),
      ),
    ).toBeNull();
    expect(
      turnTitle(
        at({
          name: "quest",
          teamIds: [ids.kay, ids.mira],
          playedIds: [],
          playedCount: 0,
          onTeam: false,
          yourCard: null,
        }),
      ),
    ).toBeNull();
  });

  it("never names a role", () => {
    const names = Object.values(ROLES).map((r) => r.name);

    for (const view of [
      ...Object.values(roleViews),
      ...Object.values(tableViews),
    ]) {
      const title = turnTitle(view) ?? "";

      for (const name of names) {
        expect(title).not.toContain(name);
      }
    }
  });
});
