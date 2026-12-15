import { describe, expect, test } from "vitest";
import { COMMENT_LIMIT, fitComment } from "./evidence-comment.mjs";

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
  test("a body under the limit is posted unchanged", () => {
    const small = body([screen("app", "01-landing", 100)]);

    expect(fitComment(small, { folder: FOLDER })).toEqual({
      text: small,
      shown: [],
      linked: [],
    });
  });

  test("a body over the limit is cut at a group boundary and links every dropped group", () => {
    const big = body([
      screen("app", "01-landing", 2000),
      screen("app", "02-lobby", 2000),
      screen("game", "01-role", 30_000),
      screen("game", "02-vote", 30_000),
      screen("game", "03-quest", 30_000),
      screen("vale", "01-landing", 2000),
    ]);
    const fitted = fitComment(big, { folder: FOLDER });

    expect(big.length).toBeGreaterThan(COMMENT_LIMIT);
    expect(fitted.text.length).toBeLessThanOrEqual(COMMENT_LIMIT);
    expect(fitted.shown).toEqual(["app", "vale"]);
    expect(fitted.linked).toEqual(["game"]);
    expect(fitted.text).toContain("#### app · 02-lobby");
    expect(fitted.text).toContain("#### vale · 01-landing");
    expect(fitted.text).not.toContain("#### game · ");
    expect(fitted.text).toContain(
      `#### game: 3 screens, linked\n\nToo long to show in this comment. Open [the run's folder](${FOLDER}) and look for the files that start with \`game--\`.`,
    );
    expect(fitted.text).toContain(
      "**2 of 3 groups are shown in full. 1 is linked in place instead",
    );
    expect(fitted.text.indexOf("groups are shown in full")).toBeLessThan(
      fitted.text.indexOf("Intro."),
    );
    expect(tables(fitted.text).open).toBe(tables(fitted.text).close);
  });

  test("groups keep their order whether shown or linked", () => {
    const big = body([
      screen("app", "01-landing", 40_000),
      screen("charm", "01-hit", 40_000),
      screen("end", "01-reset", 1000),
    ]);
    const fitted = fitComment(big, { folder: FOLDER, limit: 50_000 });
    const at = (needle) => fitted.text.indexOf(needle);

    expect(fitted.shown).toEqual(["app", "end"]);
    expect(fitted.linked).toEqual(["charm"]);
    expect(at("#### app · 01-landing")).toBeLessThan(
      at("#### charm: 1 screen"),
    );
    expect(at("#### charm: 1 screen")).toBeLessThan(at("#### end · 01-reset"));
  });

  test("every group is linked when not even one fits", () => {
    const big = body([
      screen("app", "01-landing", 70_000),
      screen("game", "01-role", 70_000),
    ]);
    const fitted = fitComment(big, { folder: FOLDER });

    expect(fitted.text.length).toBeLessThanOrEqual(COMMENT_LIMIT);
    expect(fitted.linked).toEqual(["app", "game"]);
    expect(fitted.text).toContain("**0 of 2 groups are shown in full. 2 are");
    expect(fitted.text).not.toContain("<table>");
  });

  test("a summary too long to fit fails loudly instead of posting a cut body", () => {
    const huge = `${"y".repeat(COMMENT_LIMIT + 1)}${screen("app", "01", 10)}`;

    expect(() => fitComment(huge, { folder: FOLDER })).toThrow(
      /summary alone is over/,
    );
  });
});
