import { describe, expect, it } from "vitest";
import type { GameView, PhaseView } from "@/shared/views";
import { PLAYER_IDS as ids, tableViews } from "./table-fixtures";
import {
  answerSentence,
  answerWords,
  examineLabel,
  findingRows,
  findingsSummary,
  ladyLineWords,
  ladyRows,
  ladyTurnWords,
  recordRows,
  recordSummary,
  type LadyPhase,
} from "./lady-words";

const base = tableViews.propose;

function at(phase: PhaseView, overrides: Partial<GameView> = {}): GameView {
  return { ...base, ...overrides, phase };
}

const ladyPhase = (holderId: string): LadyPhase => ({
  name: "lady",
  holderId,
  eligibleIds: [ids.ansel, ids.mira, ids.tobias, ids.isolde, ids.bram].filter(
    (id) => id !== holderId,
  ),
});

describe("the Lady's turn", () => {
  it("tells the holder what the Lady does", () => {
    const phase = ladyPhase(ids.wren);
    const words = ladyTurnWords(at(phase), phase);

    expect(words.eyebrow).toBe("For your eyes only");
    expect(words.title).toBe("The Lady of the Lake");
    expect(words.body).toContain("Good or Evil, but not their role");
  });

  it("tells everyone else who is choosing, and nothing more", () => {
    const phase = ladyPhase(ids.kay);
    const words = ladyTurnWords(at(phase), phase);

    expect(words.eyebrow).toBe("After quest 2");
    expect(words.body).toBe(
      "Kay holds the Lady and is choosing who to examine. Only Kay will see the answer.",
    );
  });

  it("locks the holder and past holders with a reason", () => {
    const phase = ladyPhase(ids.wren);
    const rows = ladyRows(at(phase), phase);
    const byId = new Map(rows.map((r) => [r.id, r]));

    expect(byId.get(ids.wren)).toEqual({
      id: ids.wren,
      name: "You",
      reason: "You hold the Lady",
    });
    expect(byId.get(ids.kay)?.reason).toBe(
      "Held the Lady before. Can't be examined.",
    );
    expect(byId.get(ids.mira)?.reason).toBeNull();
  });

  it("names the pick on the confirm button", () => {
    expect(examineLabel(base, null)).toBe("Choose a player");
    expect(examineLabel(base, ids.kay)).toBe("Examine Kay");
  });
});

describe("the Lady's answer", () => {
  it("covers the answer and says where the Lady goes", () => {
    expect(answerWords(base, ids.mira)).toEqual({
      covered: "Press and hold to see Mira's loyalty.",
      passes: "The Lady passes to Mira.",
    });
  });

  it("says Good or Evil in a sentence", () => {
    expect(answerSentence("Mira", "good")).toBe("Mira is Good.");
    expect(answerSentence("Mira", "evil")).toBe("Mira is Evil.");
  });
});

describe("the public line", () => {
  it("tells the table who examined whom, never the answer", () => {
    const words = ladyLineWords(
      base,
      { holderId: ids.kay, targetId: ids.mira },
      1,
    );

    expect(words).toEqual({
      said: "Kay examined Mira.",
      passes: "The Lady passes to Mira. Only Kay knows the answer.",
      yours: null,
    });
    expect(JSON.stringify(words)).not.toMatch(/Good|Evil/);
  });

  it("talks to the holder and the new holder in their own words", () => {
    expect(
      ladyLineWords(base, { holderId: ids.wren, targetId: ids.mira }, 1),
    ).toMatchObject({
      said: "You examined Mira.",
      passes: "The Lady passes to Mira. Only you know the answer.",
    });
    expect(
      ladyLineWords(base, { holderId: ids.kay, targetId: ids.wren }, 1).yours,
    ).toBe("You hold the Lady now. You examine after the next quest.");
    expect(
      ladyLineWords(base, { holderId: ids.kay, targetId: ids.wren }, 3).yours,
    ).toBe("The Lady's work is done for this game.");
  });
});

describe("a Lady's pick made when time ran out", () => {
  const entry = { holderId: ids.kay, targetId: ids.mira };
  const view = at(base.phase, {
    ladyLog: [entry],
    timeouts: [
      { kind: "lady", questIndex: 2, fromId: ids.kay, toId: ids.mira },
    ],
  });

  it("tells the table the pick was random, never the answer", () => {
    const words = ladyLineWords(view, entry, 1);

    expect(words.said).toBe("Time ran out: the Lady chose Mira at random.");
    expect(JSON.stringify(words)).not.toMatch(/Good|Evil/);
    expect(ladyLineWords(base, entry, 1).said).toBe("Kay examined Mira.");
  });

  it("marks the record row as chosen at random", () => {
    expect(recordRows(view)).toEqual([
      { quest: "After quest 2", line: "Kay examined Mira, chosen at random" },
    ]);
  });
});

describe("the record and your findings", () => {
  it("lists each use after its quest", () => {
    const view = at(base.phase, {
      ladyLog: [
        { holderId: ids.kay, targetId: ids.mira },
        { holderId: ids.mira, targetId: ids.wren },
      ],
    });

    expect(recordRows(view)).toEqual([
      { quest: "After quest 2", line: "Kay examined Mira" },
      { quest: "After quest 3", line: "Mira examined you" },
    ]);
    expect(recordSummary(view)).toBe("2 of 3 used");
    expect(recordSummary(base)).toBe("Not used yet");
  });

  it("keeps the holder's answers by name", () => {
    const view = at(base.phase, {
      you: {
        ...base.you,
        ladyResults: [{ playerId: ids.mira, alignment: "evil" }],
      },
    });

    expect(findingsSummary(view)).toBe("1 finding");
    expect(findingRows(view)).toEqual([
      { id: ids.mira, name: "Mira", alignment: "evil" },
    ]);
  });
});
