import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ROLES, type Role } from "@/shared/roles";
import type { GameView, PhaseView } from "@/shared/views";
import {
  assassinationView,
  endingView,
  PLAYER_IDS as ids,
  roleViews,
  tableViews,
} from "@/components/table/table-fixtures";
import { RolePeek } from "./role-peek";

const EVERY_ROLE: ReadonlyArray<Role> = [
  "merlin",
  "percival",
  "servant",
  "assassin",
  "minion",
  "mordred",
  "morgana",
  "oberon",
];
const EVERY_PHASE: ReadonlyArray<PhaseView> = [
  roleViews.merlin.phase,
  tableViews.propose.phase,
  tableViews.vote.phase,
  tableViews.quest.phase,
  { name: "lady", holderId: ids.wren, eligibleIds: [ids.kay] },
  assassinationView().phase,
  endingView("hit").phase,
];

function atRest(role: Role, phase: PhaseView): string {
  const base = tableViews.propose;
  const view: GameView = {
    ...base,
    phase,
    you: { ...base.you, role, alignment: ROLES[role].alignment },
  };

  return renderToStaticMarkup(createElement(RolePeek, { view }));
}

describe("the Your role button at rest", () => {
  it("is the same for every role in every phase @10b-check-6", () => {
    const drawn = new Set(
      EVERY_ROLE.flatMap((role) =>
        EVERY_PHASE.map((phase) => atRest(role, phase)),
      ),
    );

    expect(drawn.size).toBe(1);
    expect([...drawn][0]).toContain("Your role");
  });
});
