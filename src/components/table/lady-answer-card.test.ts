import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Alignment } from "@/shared/roles";
import type { GameView } from "@/shared/views";
import { LadyAnswerCard } from "./lady-answer-card";
import { LadyFindings } from "./lady-findings";
import { PLAYER_IDS as ids, tableViews } from "./table-fixtures";

const sound = vi.hoisted(() => ({ play: vi.fn() }));
const held = vi.hoisted(() => ({ revealed: false }));

vi.mock("@/client/sound", () => sound);

vi.mock("@/client/use-hold-to-reveal", () => ({
  useHoldToReveal: () => ({
    revealed: held.revealed,
    holdProps: { "aria-pressed": held.revealed, style: {} },
  }),
}));

const base = tableViews.propose;

function card(alignment: Alignment, revealed = false): string {
  held.revealed = revealed;

  return renderToStaticMarkup(
    createElement(LadyAnswerCard, {
      view: base,
      targetId: ids.mira,
      alignment,
    }),
  );
}

function withoutAnswer(html: string): string {
  return html
    .replaceAll(/<svg[\s\S]*?<\/svg>/g, "<svg/>")
    .replaceAll(/\b(Good|Evil)\b/g, "ANSWER")
    .replaceAll(/var\(--(good|evil)\)/g, "var(--answer)");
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

  it("plays no sound for either answer @5c-check-8", () => {
    card("good");
    card("evil");
    expect(sound.play).not.toHaveBeenCalled();
  });
});

describe("the Lady's answer when held", () => {
  it("says the loyalty with a shape and a word, not colour alone", () => {
    const good = card("good", true);
    const evil = card("evil", true);

    expect(good).toContain("Mira is Good.");
    expect(evil).toContain("Mira is Evil.");
    expect(good).toContain("var(--good)");
    expect(evil).toContain("var(--evil)");
    expect(good.match(/<svg[\s\S]*?<\/svg>/g)).not.toEqual(
      evil.match(/<svg[\s\S]*?<\/svg>/g),
    );
  });

  it("differs only in the icon, the word and the tint @5c-check-8", () => {
    expect(withoutAnswer(card("good", true))).toBe(
      withoutAnswer(card("evil", true)),
    );
  });

  it("plays no sound for either answer @5c-check-8", () => {
    sound.play.mockClear();
    card("good", true);
    card("evil", true);
    expect(sound.play).not.toHaveBeenCalled();
  });
});
