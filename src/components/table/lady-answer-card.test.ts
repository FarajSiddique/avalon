import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Alignment } from "@/shared/roles";
import type { GameView } from "@/shared/views";
import { LadyAnswerCard } from "./lady-answer-card";
import { LadyAnswerFace } from "./lady-answer-face";
import { LadyFindings } from "./lady-findings";
import { PLAYER_IDS as ids, tableViews } from "./table-fixtures";

const sound = vi.hoisted(() => ({ play: vi.fn() }));

vi.mock("@/client/sound", () => sound);

const base = tableViews.propose;

function card(alignment: Alignment): string {
  return renderToStaticMarkup(
    createElement(LadyAnswerCard, {
      view: base,
      targetId: ids.mira,
      alignment,
    }),
  );
}

function findings(alignment: Alignment): string {
  const view: GameView = {
    ...base,
    you: {
      ...base.you,
      ladyResults: [{ playerId: ids.mira, alignment }],
    },
  };

  return renderToStaticMarkup(createElement(LadyFindings, { view }));
}

describe("the Lady's answer while covered", () => {
  it("is the same for a Good and an Evil answer", () => {
    expect(card("good")).toBe(card("evil"));
    expect(card("good")).not.toMatch(/Good|Evil|data-lady-answer/);
  });

  it("keeps your findings covered the same way", () => {
    expect(findings("good")).toBe(findings("evil"));
    expect(findings("good")).not.toMatch(/Good|Evil/);
  });

  it("plays no sound for either answer", () => {
    card("good");
    card("evil");
    expect(sound.play).not.toHaveBeenCalled();
  });
});

describe("the Lady's answer when held", () => {
  it("says the loyalty with a shape and a word, not colour alone", () => {
    const good = renderToStaticMarkup(
      createElement(LadyAnswerFace, { name: "Mira", alignment: "good" }),
    );
    const evil = renderToStaticMarkup(
      createElement(LadyAnswerFace, { name: "Mira", alignment: "evil" }),
    );

    expect(good).toContain("Mira is Good.");
    expect(evil).toContain("Mira is Evil.");
    expect(good.replaceAll("Good", "X")).not.toBe(evil.replaceAll("Evil", "X"));
  });
});
