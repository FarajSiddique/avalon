import { describe, expect, test } from "vitest";
import { COMMENT_BUDGET, fitComment, sizeOf } from "./evidence-comment.mjs";

const FOLDER =
  "https://github.com/FarajSiddique/avalon/tree/ci-evidence/pr-1/abc1234";

function screen(group, name, size) {
  return `\n#### ${group} · ${name}\n\n<table><tr><td>${"x".repeat(size)}</td></tr>\n</table>\n`;
}

function body(screens) {
  return `<!-- avalon-evidence -->\n### Evidence for abc1234\n\nIntro.\n\nEvery group ran.\n${screens.join("")}`;
}

function tables(text) {
  return {
    open: text.split("<table>").length - 1,
    close: text.split("</table>").length - 1,
  };
}

describe("fitComment", () => {
  test("a body under the budget is posted unchanged", () => {
    const small = body([
      screen("app", "01-landing", 100),
      screen("app", "02-lobby", 100),
    ]);

    expect(fitComment(small, { folder: FOLDER })).toEqual({
      text: small,
      shown: [2],
      linked: [0],
    });
  });

  test("a group too big to show whole keeps its first screens and links the rest", () => {
    const big = body([
      screen("app", "01-landing", 2000),
      screen("game", "01-role", 20_000),
      screen("game", "02-vote", 20_000),
      screen("game", "03-quest", 20_000),
      screen("vale", "01-landing", 2000),
    ]);
    const fitted = fitComment(big, { folder: FOLDER, budget: 50_000 });

    expect(sizeOf(big)).toBeGreaterThan(50_000);
    expect(sizeOf(fitted.text)).toBeLessThanOrEqual(50_000);
    expect(fitted.shown).toEqual([1, 2, 1]);
    expect(fitted.linked).toEqual([0, 1, 0]);
    expect(fitted.text).toContain("#### game · 02-vote");
    expect(fitted.text).not.toContain("#### game · 03-quest");
    expect(fitted.text).toContain(
      `#### game: 1 more screen linked\n\nToo long to show in this comment. Open [the run's folder](${FOLDER}) and look for the files that start with \`game--\`.`,
    );
    expect(fitted.text).toContain("#### vale · 01-landing");
    expect(fitted.text).toContain(
      "**4 of 5 screens are shown. The other 1 are linked by group, to keep this comment under 50,000 bytes.**",
    );
    expect(fitted.text.indexOf("screens are shown")).toBeLessThan(
      fitted.text.indexOf("Intro."),
    );
    expect(tables(fitted.text).open).toBe(tables(fitted.text).close);
  });

  test("screens and links keep the body's order", () => {
    const big = body([
      screen("app", "01-landing", 40_000),
      screen("charm", "01-hit", 40_000),
      screen("end", "01-reset", 1000),
    ]);
    const fitted = fitComment(big, { folder: FOLDER, budget: 50_000 });
    const at = (needle) => fitted.text.indexOf(needle);

    expect(fitted.shown).toEqual([1, 0, 1]);
    expect(at("#### app · 01-landing")).toBeLessThan(
      at("#### charm: 1 screen linked"),
    );
    expect(at("#### charm: 1 screen linked")).toBeLessThan(
      at("#### end · 01-reset"),
    );
  });

  test("every screen is linked when not even one fits", () => {
    const big = body([
      screen("app", "01-landing", 70_000),
      screen("game", "01-role", 70_000),
      screen("game", "02-vote", 70_000),
    ]);
    const fitted = fitComment(big, { folder: FOLDER, budget: 60_000 });

    expect(sizeOf(fitted.text)).toBeLessThanOrEqual(60_000);
    expect(fitted.shown).toEqual([0, 0]);
    expect(fitted.text).toContain("#### game: 2 screens linked");
    expect(fitted.text).toContain("**0 of 3 screens are shown.");
    expect(fitted.text).not.toContain("<table>");
  });

  test("the budget counts UTF-8 bytes, not characters", () => {
    const wide = body([
      screen("app", "01", 10),
      `\n#### app · 02\n\n<table><tr><td>${"·".repeat(30_000)}</td></tr>\n</table>\n`,
    ]);

    expect(wide.length).toBeLessThan(50_000);
    expect(fitComment(wide, { folder: FOLDER, budget: 50_000 }).shown).toEqual([
      1,
    ]);
  });

  test("a summary too long to fit fails loudly instead of posting a cut body", () => {
    const huge = `${"y".repeat(COMMENT_BUDGET + 1)}${screen("app", "01", 10)}`;

    expect(() => fitComment(huge, { folder: FOLDER })).toThrow(
      /summary alone is over/,
    );
  });
});
