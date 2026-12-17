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
    expect(specId("# Phase 6 Spec: x")).toBe("6");
    expect(specId("# Phase 6 — spec")).toBe("6");
    expect(specId("# Phase 1: The Lobby Implementation Plan")).toBeNull();
    expect(specId("# Plan\n\n# Phase 6 spec: quoted later")).toBeNull();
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

  test("refuses checks that are not numbered 1 to N", () => {
    const repeated = "**Checks**\n\n1. a\n1. b\n1. c";
    const gap = "**Checks**\n\n1. a\n3. b";

    for (const body of [repeated, gap]) {
      expect(
        problems([spec(body)], [{ path: "e2e/x.e2e.ts", text: "@9a-check-1" }]),
      ).toEqual([expect.stringContaining("Number them 1 to")]);
    }
  });

  test("refuses a title that looks like a spec but does not parse", () => {
    expect(
      problems([{ path: "p.md", text: "# Phase 6: the spec for x" }], []),
    ).toEqual([expect.stringContaining("looks like a phase spec")]);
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
  expect(tests.map((file) => file.path)).not.toContain(
    path.join("scripts", "lib", "spec-checks.test.mjs"),
  );
  expect(tests.map((file) => file.path)).toContain(
    path.join("scripts", "restart-check.mjs"),
  );
});
