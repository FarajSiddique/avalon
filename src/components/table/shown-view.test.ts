import { describe, expect, it } from "vitest";
import { roleTip } from "@/components/role/role-tip";
import { shownView, viewAt } from "./shown-view";
import { assassinationView, tableViews } from "./table-fixtures";

describe("the view a player is being shown", () => {
  it("is the live view when nothing is held back", () => {
    expect(shownView(tableViews.quest, null)).toBe(tableViews.quest);
    expect(viewAt(tableViews.quest, null)).toBe(tableViews.quest);
  });

  it("keeps the quest's phase, and so its tip, after the final quest resolves", () => {
    const live = assassinationView(true);
    const shown = viewAt(live, tableViews.quest);

    expect(shown.phase).toBe(tableViews.quest.phase);
    expect(roleTip(shown)).toBe("Fail sinks the quest. Success buys trust.");
    expect(roleTip(live)).toBe("Who kept avoiding Evil without saying why?");
  });

  it("keeps what you know live", () => {
    const live = assassinationView(true);

    expect(viewAt(live, tableViews.quest).you).toBe(live.you);
  });
});
