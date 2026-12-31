import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import {
  MAX_REJECTIONS,
  QUESTS_TO_WIN,
  QUEST_COUNT,
  QUEST_TEAM_SIZES,
  TEAM_BALANCE,
  TURN_TIMER_SECONDS,
  failsRequired,
} from "@/shared/constants";
import { ROLES } from "@/shared/roles";
import type { GameSettings } from "@/shared/views";
import { GuideContent } from "./guide-content";
import { guideRoom, type GuideRoom } from "./guide-room";
import { PLAYER_COUNTS, QUEST_INDEXES, numberWord } from "./guide-words";

const PLAIN: GameSettings = {
  optionalRoles: [],
  ladyOfTheLake: false,
  turnTimer: null,
};

const render = (room: GuideRoom | null) =>
  renderToStaticMarkup(createElement(GuideContent, { room, heading: "h2" }));

const text = (html: string) =>
  html
    .replaceAll(/<[^>]+>/g, " ")
    .replaceAll("&#x27;", "'")
    .replaceAll(/\s+/g, " ");

const rolesIn = (html: string) =>
  [...html.matchAll(/data-guide-role="(\w+)"/g)].map((match) => match[1]);

function rowsOf(html: string, table: "sides" | "quests") {
  const body = new RegExp(
    `data-guide-table="${table}".*?<tbody>(.*?)</tbody>`,
  ).exec(html)?.[1];

  return [...(body ?? "").matchAll(/<tr>(.*?)<\/tr>/g)].map((row) =>
    text(row[1] ?? "")
      .trim()
      .split(" "),
  );
}

const sidesRow = (n: (typeof PLAYER_COUNTS)[number]) =>
  [n, TEAM_BALANCE[n].good, TEAM_BALANCE[n].evil].map(String);

const questsRow = (n: (typeof PLAYER_COUNTS)[number]) => [
  String(n),
  ...QUEST_TEAM_SIZES[n].map(
    (size, index) => `${size}${failsRequired(n, index) > 1 ? "*" : ""}`,
  ),
];

function expectCopyNumbers(copy: string) {
  const sunk = QUEST_COUNT - QUESTS_TO_WIN + 1;

  expect(copy).toContain(
    `Good wins by completing ${numberWord(QUESTS_TO_WIN)} quests. Evil wins by sinking ${numberWord(sunk)}.`,
  );
  expect(copy.toLowerCase()).toContain(
    `${numberWord(MAX_REJECTIONS)} rejected teams in a row and evil wins`,
  );
  expect(copy).toContain(
    `If Good completes ${numberWord(QUESTS_TO_WIN)} quests, the Assassin gets one guess`,
  );
}

describe("the guide matches the rules (10a check 1)", () => {
  test("the page has a row for every table size and every role", () => {
    const html = render(null);

    expect(rowsOf(html, "sides")).toEqual(PLAYER_COUNTS.map(sidesRow));
    expect(rowsOf(html, "quests")).toEqual(PLAYER_COUNTS.map(questsRow));
    expect(new Set(rolesIn(html))).toEqual(new Set(Object.keys(ROLES)));
    expect(rolesIn(html)).toHaveLength(Object.keys(ROLES).length);
    expectCopyNumbers(text(html));
    expect(text(html)).toContain(
      "With 7 or more players, quest 4 needs two Fails to sink.",
    );
    expect(text(html)).toContain(
      `between ${TURN_TIMER_SECONDS[0]} and ${TURN_TIMER_SECONDS.at(-1)} seconds`,
    );
  });

  test.each(PLAYER_COUNTS)("a room of %i shows only its own row", (n) => {
    const html = render({ playerCount: n, settings: PLAIN });
    const hard = QUEST_INDEXES.find((index) => failsRequired(n, index) > 1);

    expect(rowsOf(html, "sides")).toEqual([sidesRow(n)]);
    expect(rowsOf(html, "quests")).toEqual([questsRow(n)]);
    expectCopyNumbers(text(html));

    if (hard === undefined) {
      expect(text(html)).not.toContain("Fails to sink");
    } else {
      expect(text(html)).toContain(
        `Quest ${hard + 1} needs ${numberWord(failsRequired(n, hard))} Fails to sink.`,
      );
    }
  });

  test("every role row says its name, side, summary and knowledge", () => {
    const copy = text(render(null));

    for (const role of Object.values(ROLES)) {
      const side = role.alignment === "good" ? "Good" : "Evil";

      expect(copy).toMatch(
        new RegExp(
          `${role.name} ${side}( Optional)? ${role.summary} ${role.knowledge}`.replaceAll(
            ".",
            String.raw`\.`,
          ),
        ),
      );
    }
  });
});

describe("the guide fits the room (10a check 2)", () => {
  const settings: GameSettings = {
    ...PLAIN,
    optionalRoles: ["percival", "morgana"],
  };

  test("seven players with Percival and Morgana see only those roles", () => {
    const html = render({ playerCount: 7, settings });

    expect(rolesIn(html)).toEqual([
      "merlin",
      "percival",
      "servant",
      "assassin",
      "minion",
      "morgana",
    ]);
    expect(rowsOf(html, "sides")).toEqual([sidesRow(7)]);
    expect(html).not.toContain("Optional");
    expect(html).not.toContain("Lady");
    expect(html).not.toContain("Turn timer");
  });

  test("it is identical for every seat", () => {
    const seats = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"].map((id) => ({
      id,
    }));
    const pages = Object.keys(ROLES).map((role, index) => {
      const view = { players: seats, settings, you: { ...seats[index], role } };

      return render(guideRoom(view));
    });

    expect(new Set(pages).size).toBe(1);
  });

  test("the Minion goes when the extra Evil roles fill every Evil seat", () => {
    const room = { ...settings, optionalRoles: ["morgana" as const] };

    expect(rolesIn(render({ playerCount: 5, settings: room }))).not.toContain(
      "minion",
    );
  });

  test("the Lady and the timer show only when they are on", () => {
    const lady = text(
      render({ playerCount: 7, settings: { ...PLAIN, ladyOfTheLake: true } }),
    );
    const timer = text(
      render({ playerCount: 7, settings: { ...PLAIN, turnTimer: 60 } }),
    );

    expect(lady).toContain("Lady of the Lake");
    expect(lady).not.toContain("Turn timer");
    expect(timer).toContain("quest card gets 60 seconds.");
    expect(timer).not.toContain("Lady");

    for (const copy of [lady, timer, text(render(null))]) {
      expect(copy.includes("Turn timer")).toBe(
        copy.includes(
          "If the leader runs out of time, the lead passes on and it counts as a rejected team.",
        ),
      );
    }
  });

  test("Percival is told he knows Merlin for certain only when Morgana is out", () => {
    const certain =
      "Morgana is not in this game, so you see only Merlin and know for certain.";
    const alone = text(
      render({
        playerCount: 5,
        settings: { ...PLAIN, optionalRoles: ["percival"] },
      }),
    );
    const both = text(render({ playerCount: 7, settings }));

    expect(alone).toContain(certain);
    expect(alone).not.toContain(ROLES.percival.knowledge);

    for (const copy of [both, text(render(null))]) {
      expect(copy).toContain(ROLES.percival.knowledge);
      expect(copy).not.toContain(certain);
    }
  });

  test("a lobby still short of players shows every table size", () => {
    const html = render({ playerCount: 2, settings: PLAIN });

    expect(rowsOf(html, "sides")).toHaveLength(PLAYER_COUNTS.length);
  });
});
