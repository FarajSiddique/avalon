import { describe, expect, it } from "vitest";
import type { Role } from "@/shared/roles";
import type { GameView, WinReason } from "@/shared/views";
import {
  assassinationWords,
  endingCaption,
  hostResetLine,
  hostWaitLine,
  nameButton,
  namingOf,
  openingLine,
  rolesBySide,
  verdictLine,
  yourLine,
} from "./end-words";
import { turnTitle } from "./game-words";
import {
  endingView,
  PLAYER_IDS as ids,
  roleViews,
  type EndingOutcome,
} from "./table-fixtures";

const roles = {
  [ids.wren]: "merlin",
  [ids.ansel]: "percival",
  [ids.mira]: "servant",
  [ids.tobias]: "assassin",
  [ids.isolde]: "servant",
  [ids.kay]: "morgana",
  [ids.bram]: "minion",
} satisfies Record<string, Role>;

function over(
  reason: WinReason,
  assassinTargetId: string | null = null,
  you: GameView["you"] = roleViews.merlin.you,
): GameView {
  return {
    ...roleViews.merlin,
    you,
    phase: {
      name: "game_over",
      winner: reason === "merlin_survived" ? "good" : "evil",
      reason,
      roles,
      assassinTargetId,
    },
  };
}

function phaseOf(view: GameView) {
  if (view.phase.name !== "game_over") {
    throw new Error("Not game over");
  }

  return view.phase;
}

describe("the verdict", () => {
  it("says why for each of the four reasons", () => {
    const lines = [
      over("merlin_survived", ids.mira),
      over("merlin_assassinated", ids.wren),
      over("three_quests_failed"),
      over("five_rejections"),
    ].map((view) => verdictLine(view, phaseOf(view)));

    expect(lines).toEqual([
      "The Assassin named Mira. Merlin was Wren, and stays hidden.",
      "The Assassin named Wren, and Wren was Merlin.",
      "Three quests failed.",
      "Five teams were rejected in a row.",
    ]);
  });

  it("tells you your role and who won", () => {
    const view = over("merlin_survived", ids.mira);

    expect(yourLine(view, phaseOf(view))).toBe("You were Merlin. Good wins.");

    const assassin = over("merlin_assassinated", ids.wren, {
      ...roleViews.assassin.you,
    });

    expect(yourLine(assassin, phaseOf(assassin))).toBe(
      "You were the Assassin. Evil wins.",
    );

    const servant = over("three_quests_failed", null, {
      ...roleViews.merlin.you,
      id: ids.mira,
      role: "servant",
    });

    expect(yourLine(servant, phaseOf(servant))).toBe(
      "You were a Loyal Servant of Arthur. Evil wins.",
    );
  });
});

describe("every role", () => {
  it("lists each side in seat order, Servants and Minions by name only", () => {
    const view = over("five_rejections");

    expect(rolesBySide(view, phaseOf(view)).map((side) => side.line)).toEqual([
      "Good: Wren (Merlin), Ansel (Percival), Mira and Isolde.",
      "Evil: Tobias (Assassin), Kay (Morgana) and Bram.",
    ]);
  });
});

describe("the assassination's words", () => {
  it("are the same for everyone but the Assassin", () => {
    expect(assassinationWords(false).title).toBe("The Assassin is choosing");
    expect(assassinationWords(false).note).toBe(
      "Evil may now talk it over out loud. The Assassin has the final say. Good, keep a straight face.",
    );
    expect(assassinationWords(true).title).toBe("Name Merlin");
    expect(assassinationWords(false).lead).toBe("Good completed three quests.");
    expect(assassinationWords(false).rule).toBe(
      "Now the Assassin gets one guess at Merlin. Name him, and Evil wins.",
    );
  });

  it("name the pick on the button, or ask for one", () => {
    expect(nameButton(roleViews.assassin, null)).toBe("Choose a player");
    expect(nameButton(roleViews.assassin, ids.kay)).toBe("Name Kay as Merlin");
  });

  it("give every phone the same tab title, Assassin or not", () => {
    const watching: GameView = {
      ...roleViews.merlin,
      phase: { name: "assassination" },
    };
    const choosing: GameView = {
      ...roleViews.assassin,
      phase: {
        name: "assassination",
        assassinId: ids.tobias,
        candidateIds: [ids.wren, ids.ansel],
      },
    };

    expect(turnTitle(watching)).toBe("The Assassin is choosing · Avalon");
    expect(turnTitle(choosing)).toBe(turnTitle(watching));
    expect(turnTitle(over("merlin_survived", ids.mira))).toBe(
      "Good wins · Avalon",
    );
  });
});

describe("play again", () => {
  it("names the host a guest waits for", () => {
    expect(hostWaitLine(roleViews.assassin)).toBe(
      "Waiting for Wren to take everyone back to the lobby.",
    );
  });

  it("names the host who already took the table back", () => {
    expect(hostResetLine(roleViews.assassin)).toBe(
      "Wren took everyone back to the lobby.",
    );
  });
});

function openingFor(outcome: EndingOutcome, you: GameView["you"]) {
  const view = { ...endingView(outcome), you };
  const naming = namingOf(phaseOf(view));

  if (!naming) {
    throw new Error("Nobody was named");
  }

  return {
    caption: openingLine(view, naming),
    title: turnTitle(view, false),
  };
}

describe("the opening of the ending", () => {
  const isolde = endingView("hit").you;
  const wren = { ...isolde, id: ids.wren, role: "assassin" as const };
  const tobias = { ...isolde, id: ids.tobias };

  it("says who names whom, the same for a hit and a miss", () => {
    expect(openingFor("hit", isolde)).toEqual(openingFor("miss", isolde));
    expect(openingFor("hit", wren)).toEqual(openingFor("miss", wren));
    expect(openingFor("hit", tobias)).toEqual(openingFor("miss", tobias));
  });

  it("speaks to the Assassin, the named player and everyone else", () => {
    expect(openingFor("miss", wren).caption).toBe("You name Tobias.");
    expect(openingFor("miss", tobias).caption).toBe("You are named.");
    expect(openingFor("miss", isolde).caption).toBe("Wren names Tobias.");
  });

  it("keeps the tab title neutral until the strike", () => {
    expect(openingFor("hit", isolde).title).toBe("The game is over · Avalon");
    expect(turnTitle(endingView("hit"))).toBe("Evil wins · Avalon");
    expect(turnTitle(endingView("miss"))).toBe("Good wins · Avalon");
  });

  it("has no opening when nobody was named", () => {
    expect(namingOf(phaseOf(over("three_quests_failed")))).toBeNull();
  });
});

function captionFor(
  outcome: EndingOutcome,
  you: GameView["you"],
  beat: { struck: boolean; merlin: boolean },
) {
  const view = { ...endingView(outcome), you };

  return endingCaption(view, phaseOf(view), beat);
}

describe("the ending's captions", () => {
  const isolde = endingView("hit").you;
  const wren = { ...isolde, id: ids.wren, role: "assassin" as const };
  const tobias = { ...isolde, id: ids.tobias };
  const mira = { ...isolde, id: ids.mira };

  const before = { struck: false, merlin: false };
  const struck = { struck: true, merlin: false };
  const revealed = { struck: true, merlin: true };

  it("opens with the naming for a hit and a miss alike", () => {
    for (const you of [isolde, wren, tobias]) {
      expect(captionFor("hit", you, before)).toBe(
        captionFor("miss", you, before),
      );
      expect(captionFor("hit", you, before)).toBe(
        openingFor("hit", you).caption,
      );
    }
  });

  it("says Merlin is found at the strike of a hit", () => {
    expect(captionFor("hit", isolde, struck)).toBe("Merlin is found.");
    expect(captionFor("hit", wren, revealed)).toBe("Merlin is found.");
    expect(captionFor("hit", tobias, struck)).toBe("You are found.");
  });

  it("says who was fooled at the strike of a miss, then names Merlin", () => {
    expect(captionFor("miss", isolde, struck)).toBe("Tobias fooled Wren.");
    expect(captionFor("miss", wren, struck)).toBe("Tobias fooled you.");
    expect(captionFor("miss", tobias, struck)).toBe("You fooled Wren.");
    expect(captionFor("miss", isolde, revealed)).toBe("Mira was Merlin.");
    expect(captionFor("miss", mira, revealed)).toBe("You were Merlin.");
  });

  it("has no caption when nobody was named", () => {
    const view = over("five_rejections");

    expect(endingCaption(view, phaseOf(view), revealed)).toBe("");
  });
});
