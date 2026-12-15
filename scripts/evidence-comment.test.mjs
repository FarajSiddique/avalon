import { describe, expect, test } from "vitest";
import { COMMENT_BUDGET, fitComment, sizeOf } from "./evidence-comment.mjs";

const FOLDER =
  "https://github.com/FarajSiddique/avalon/tree/ci-evidence/pr-1/abc1234";

const SIZE = 10_000;

function screen(group, name, size = SIZE) {
  return `\n#### ${group} · ${name}\n\n<table><tr><td>${"x".repeat(size)}</td></tr>\n</table>\n`;
}

function screens(group, count) {
  return Array.from({ length: count }, (_, i) => screen(group, `0${i + 1}`));
}

function keys(group, count) {
  return Array.from({ length: count }, (_, i) => `${group}--0${i + 1}`);
}

function body(sections) {
  return `<!-- avalon-evidence -->\n### Evidence for abc1234\n\nIntro.\n\nEvery group ran.\n${sections.join("")}`;
}

function tables(text) {
  return {
    open: text.split("<table>").length - 1,
    close: text.split("</table>").length - 1,
  };
}

const SIX_FIT = 65_000;

describe("fitComment", () => {
  test("a body under the budget is posted unchanged", () => {
    const small = body([screen("app", "01", 100), screen("game", "01", 100)]);

    expect(fitComment(small, { folder: FOLDER, direct: ["game--01"] })).toEqual(
      { text: small, shown: [1, 1], linked: [0, 0] },
    );
  });

  test("this pull request's own group is shown in full even when it sorts last", () => {
    const big = body([
      ...screens("app", 3),
      ...screens("game", 6),
      ...screens("lighting", 3),
    ]);
    const fitted = fitComment(big, {
      folder: FOLDER,
      budget: SIX_FIT,
      direct: keys("lighting", 3),
    });

    expect(sizeOf(fitted.text)).toBeLessThanOrEqual(SIX_FIT);
    expect(fitted.shown).toEqual([2, 1, 3]);
    expect(fitted.text).toContain("#### lighting · 03");
    expect(fitted.text).not.toContain("#### lighting:");
    expect(fitted.text).toContain("#### app: 1 more screen linked");
    expect(fitted.text).toContain("#### game: 5 more screens linked");
    expect(fitted.text).toContain(
      "**6 of 12 screens are shown, this pull request's own screens first. The other 6 are linked by group, to keep this comment under 65,000 bytes.**",
    );
    expect(fitted.text.indexOf("screens are shown")).toBeLessThan(
      fitted.text.indexOf("Intro."),
    );
    expect(tables(fitted.text).open).toBe(tables(fitted.text).close);
  });

  test("groups that only ran for a shared file share what is left, a screen each in turn", () => {
    const big = body([
      ...screens("app", 4),
      ...screens("end", 4),
      ...screens("game", 4),
    ]);
    const fitted = fitComment(big, { folder: FOLDER, budget: SIX_FIT });

    expect(fitted.shown).toEqual([2, 2, 2]);
    expect(fitted.linked).toEqual([2, 2, 2]);
  });

  test("when the pull request's own screens alone pass the budget they split it, and the rest are links", () => {
    const big = body([
      ...screens("app", 4),
      ...screens("game", 4),
      ...screens("lighting", 2),
    ]);
    const fitted = fitComment(big, {
      folder: FOLDER,
      budget: 45_000,
      direct: [...keys("app", 4), ...keys("game", 4)],
    });

    expect(fitted.shown).toEqual([2, 2, 0]);
    expect(fitted.text).toContain("#### lighting: 2 screens linked");
    expect(fitted.text).not.toContain("#### lighting · ");
  });

  test("shown screens and links keep the body's order", () => {
    const big = body([
      screen("app", "01", 40_000),
      screen("charm", "01", 40_000),
      screen("end", "01", 1000),
    ]);
    const fitted = fitComment(big, {
      folder: FOLDER,
      budget: 50_000,
      direct: ["end--01"],
    });
    const at = (needle) => fitted.text.indexOf(needle);

    expect(fitted.shown).toEqual([1, 0, 1]);
    expect(at("#### app · 01")).toBeLessThan(at("#### charm: 1 screen linked"));
    expect(at("#### charm: 1 screen linked")).toBeLessThan(at("#### end · 01"));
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
