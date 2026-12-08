import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  markersIn,
  numberedChecks,
  problems,
  readRepo,
  specId,
} from "./spec-checks.mjs";

const spec = (body) => ({
  path: "docs/plans/09-phase-9-x.md",
  text: `# Phase 9a spec: x\n\n${body}`,
});

const CHECKS = [
  "**Checks (e2e and unit)**",
  "",
  "1. **One**: a.",
  "2. **Two**: b.",
  "",
  "---",
  "",
  "3. not a check",
].join("\n");

describe("reading a spec", () => {
  test("takes the phase id from the title", () => {
    expect(specId("# Phase 5c spec: the Lady")).toBe("5c");
    expect(specId("# Phase 1: The Lobby Implementation Plan")).toBeNull();
  });

  test("numbers only the items under Checks", () => {
    expect(numberedChecks(CHECKS)).toEqual([1, 2]);
    expect(numberedChecks("1. **Shot**")).toEqual([]);
  });

  test("finds each tag in a test file", () => {
    expect(
      markersIn(
        '{ tag: ["@9a-check-1", "@9a-check-12", "@9b-check-2"] }',
        "9a",
      ),
    ).toEqual([1, 12]);
  });
});

describe("tracing checks to tests", () => {
  test("names every check without a test", () => {
    const found = problems(
      [spec(CHECKS)],
      [{ path: "e2e/x.e2e.ts", text: '{ tag: "@9a-check-1" }' }],
    );

    expect(found).toEqual([
      expect.stringContaining("check 2 has no test. Add the tag @9a-check-2"),
    ]);
  });

  test("refuses a tag for a check the spec does not have", () => {
    const found = problems(
      [spec(CHECKS)],
      [{ path: "e2e/x.e2e.ts", text: "@9a-check-1 @9a-check-2 @9a-check-3" }],
    );

    expect(found).toEqual([
      "@9a-check-3 in e2e/x.e2e.ts names a check that docs/plans/09-phase-9-x.md does not have.",
    ]);
  });

  test("refuses a phase spec with no numbered checks", () => {
    const found = problems([spec("**Checks (e2e)**\n\n- a bullet")], []);

    expect(found).toEqual([expect.stringContaining("no numbered **Checks**")]);
  });

  test("leaves plans that are not phase specs alone", () => {
    expect(
      problems([{ path: "p.md", text: "# Phase 1: The Lobby Plan" }], []),
    ).toEqual([]);
  });
});

test("every numbered check in docs/plans has a test that names it", () => {
  const { specs, tests } = readRepo(path.join(import.meta.dirname, "..", ".."));

  expect(problems(specs, tests)).toEqual([]);
});
