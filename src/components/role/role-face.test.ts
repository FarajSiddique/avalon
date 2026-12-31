import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { OptionalRole } from "@/shared/roles";
import {
  PLAYER_IDS as ids,
  roleViews,
  tableViews,
} from "@/components/table/table-fixtures";
import { RoleFace } from "./role-face";

const PHASES = [
  { name: "the role reveal", phase: roleViews.merlin.phase },
  { name: "the table", phase: tableViews.propose.phase },
];

function percivalCard(
  phase: (typeof PHASES)[number]["phase"],
  optionalRoles: ReadonlyArray<OptionalRole>,
  merlinCandidateIds: Array<string>,
): string {
  const base = tableViews.propose;

  return renderToStaticMarkup(
    createElement(RoleFace, {
      view: {
        ...base,
        phase,
        settings: { ...base.settings, optionalRoles: [...optionalRoles] },
        you: {
          ...base.you,
          role: "percival",
          alignment: "good",
          knowledge: { kind: "percival", merlinCandidateIds },
        },
      },
    }),
  );
}

describe("Percival's held card", () => {
  it.each(PHASES)(
    "names Merlin for certain without Morgana, at $name",
    ({ phase }) => {
      const card = percivalCard(phase, ["percival"], [ids.mira]);

      expect(card).toContain("You see Merlin&#x27;s true face.");
      expect(card.split("You know who Merlin is.").length).toBeLessThanOrEqual(
        2,
      );
      expect(card).toContain("This is Merlin");
      expect(card).toContain("Mira");
      expect(card).toContain(
        "Morgana is not in this game, so you know for certain.",
      );
      expect(card).not.toMatch(
        /One of these|The other|tell them apart|same face|two names/,
      );
    },
  );

  it.each(PHASES)(
    "keeps two candidates with Morgana, at $name",
    ({ phase }) => {
      const card = percivalCard(
        phase,
        ["percival", "morgana"],
        [ids.mira, ids.kay],
      );

      expect(card).toContain(
        "You know Merlin, but Morgana wears the same face.",
      );
      expect(card).toContain("One of these is Merlin");
      expect(card).toContain("Mira");
      expect(card).toContain("Kay");
      expect(card).toContain(
        "The other is Morgana. You cannot tell them apart.",
      );
      expect(card).not.toContain("This is Merlin");
    },
  );
});
