import { execFileSync } from "node:child_process";
import { describe, expect, test } from "vitest";
import { GROUPS } from "../e2e/evidence-map.ts";
import { grepFor, selectGroups, summarize } from "./evidence-select.mjs";

const EVERY = Object.keys(GROUPS);

describe("selectGroups", () => {
  test("a 3c-only change runs only the quest screens", () => {
    expect(
      selectGroups(["src/components/table/quest-reveal-card.tsx"]).groups,
    ).toEqual(["@3c-quest"]);
  });

  test("a tokens change runs every group", () => {
    const picked = selectGroups(["src/styles/tokens.css"]);

    expect(picked.groups).toEqual(EVERY);
    expect(picked.everything).toBe("src/styles/tokens.css");
  });

  test("a server-only change runs nothing", () => {
    const picked = selectGroups([
      "src/server/room/room-object.ts",
      "src/server/game/engine.test.ts",
      "src/routes/api/health.ts",
      "docs/architecture.md",
    ]);

    expect(picked.groups).toEqual([]);
    expect(grepFor(picked.groups)).toBe("");
    expect(summarize(picked)).toMatch(/^No screens changed/);
  });

  test("a component file the map does not know runs every group", () => {
    const picked = selectGroups(["src/components/table/new-panel.tsx"]);

    expect(picked.groups).toEqual(EVERY);
    expect(picked.why).toEqual([
      {
        file: "src/components/table/new-panel.tsx",
        groups: EVERY,
        reason: "not in the map",
      },
    ]);
  });

  test("a unit test beside a component runs nothing", () => {
    expect(
      selectGroups(["src/components/table/quest-cards.test.ts"]).groups,
    ).toEqual([]);
  });

  test("files for two screens run both, in the map's order", () => {
    expect(
      selectGroups([
        "src/components/role/role-screen.tsx",
        "src/routes/_app/index.tsx",
      ]).groups,
    ).toEqual(["@landing", "@3a-role"]);
  });
});

/** Every screenshot test Playwright lists (no server), with its tags. */
function listShots(...args) {
  const listed = JSON.parse(
    execFileSync(
      "pnpm",
      [
        "exec",
        "playwright",
        "test",
        "--list",
        "--project=screenshots",
        "--reporter=json",
        ...args,
      ],
      { encoding: "utf8", env: { ...process.env, CI: "1" } },
    ),
  );
  const specs = [];

  const walk = (suite) => {
    for (const child of suite.suites ?? []) {
      walk(child);
    }

    for (const spec of suite.specs ?? []) {
      specs.push({
        test: `${spec.file}:${spec.line} ${spec.title}`,
        // The JSON reporter drops the tags' leading @.
        groups: spec.tags.map((tag) => `@${tag}`),
      });
    }
  };

  walk(listed);

  return specs;
}

describe("the map and the shots tests", () => {
  const specs = listShots();

  test("every shots test is in exactly one group of the map", () => {
    expect(specs.length).toBeGreaterThan(0);
    expect(
      specs.filter((s) => s.groups.filter((g) => g in GROUPS).length !== 1),
    ).toEqual([]);
  });

  test("every group in the map has a test", () => {
    const used = new Set(specs.flatMap((s) => s.groups));

    expect(EVERY.filter((g) => !used.has(g))).toEqual([]);
  });

  test("the grep for some groups runs exactly their tests", () => {
    const chosen = ["@room", "@3c-quest"];

    expect(listShots("--grep", grepFor(chosen))).toEqual(
      specs.filter((s) => s.groups.some((g) => chosen.includes(g))),
    );
  });
});
