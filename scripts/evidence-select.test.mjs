import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { ALL, GAME_GROUPS, GROUPS, WIDTHS } from "../e2e/evidence-map.ts";
import {
  changedFiles,
  grepFor,
  mapAt,
  mapEdit,
  runnersFor,
  selectGroups,
  summarize,
} from "./evidence-select.mjs";

const MAP = { ALL, GAME_GROUPS, GROUPS, WIDTHS };

const EVERY = Object.keys(GROUPS);

describe("selectGroups", () => {
  test("a 3c-only change runs only the quest screens", () => {
    expect(
      selectGroups(["src/components/table/played-cards.tsx"]).groups,
    ).toEqual(["@3c-quest"]);
  });

  test("a tokens change runs every group", () => {
    const picked = selectGroups(["src/styles/tokens.css"]);

    expect(picked.groups).toEqual(EVERY);
    expect(picked.everything).toBe("src/styles/tokens.css");
  });

  test("only groups a changed file maps to are direct, not those a shared file adds", () => {
    const picked = selectGroups([
      "src/styles/tokens.css",
      "e2e/lighting.shots.ts",
    ]);

    expect(picked.groups).toEqual(EVERY);
    expect(picked.direct).toEqual(["@199-lighting"]);
    expect(selectGroups(["src/styles/tokens.css"]).direct).toEqual([]);
  });

  test("the Round Table's files choose only the finish captures, directly", () => {
    const picked = selectGroups(["src/components/three/scenes/round-table.ts"]);

    expect(picked.groups).toEqual(["@201-finish"]);
    expect(picked.direct).toEqual(["@201-finish"]);
    expect(
      runnersFor(picked.groups, picked.direct).map((r) => [r.name, r.direct]),
    ).toEqual([
      ["201-finish-390", true],
      ["201-finish-1440", true],
    ]);
  });

  test("the scene stats helper runs the stats screens and the combined scene, directly", () => {
    const picked = selectGroups(["e2e/scene-stats.ts"]);

    const combined = [
      "@203-combined",
      "@203-combined-scene",
      "@203-combined-motion",
    ];

    expect(picked.groups).toEqual(["@stats", ...combined]);
    expect(picked.direct).toEqual(["@stats", ...combined]);
  });

  test("a file a group lists is direct for it even when every screen shares it", () => {
    const shared = "src/components/three/scene-settings.ts";
    const picked = selectGroups([shared]);

    expect(picked.groups).toEqual(EVERY);
    expect(picked.everything).toBe(shared);
    expect(picked.direct).toEqual(["@199-lighting"]);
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

  test("the table's stylesheet runs every game group, the ten-seat and long-name groups and the timer groups", () => {
    expect(
      selectGroups(["src/components/table/table-stage.css"]).groups,
    ).toEqual([
      "@3a-role",
      "@3b-vote",
      "@3c-quest",
      "@3d-ten",
      "@3e-long-names",
      "@4c-end",
      "@4c-end-more",
      "@4c-charm",
      "@5c-lady",
      "@7-timer",
      "@7-timeout",
    ]);
  });

  test("the team list runs the role group too: 3a's first table shows it", () => {
    expect(
      selectGroups(["src/components/table/team-list.tsx"]).groups,
    ).toContain("@3a-role");
  });

  test("a client hook only the landing page uses runs only the landing screens", () => {
    const picked = selectGroups(["src/client/use-hydrated.ts"]);

    expect(picked.groups).toEqual(["@landing"]);
    expect(picked.everything).toBeNull();
  });

  test("a table hook runs the in-room screens, not the scene-only groups", () => {
    const { groups } = selectGroups(["src/client/use-hold-to-reveal.ts"]);

    expect(groups).toContain("@3a-role");
    expect(groups).toContain("@room");
    expect(groups).not.toContain("@landing");
    expect(groups).not.toContain("@203-combined");
    expect(groups).not.toContain("@vale");
  });

  test("the room store and the connection still run every group", () => {
    for (const file of [
      "src/client/use-room.ts",
      "src/client/connection.ts",
      "src/client/dev-store.ts",
    ]) {
      expect(selectGroups([file]).everything).toBe(file);
    }
  });

  test("a new client file the map does not know runs every group", () => {
    const picked = selectGroups(["src/client/use-new-thing.ts"]);

    expect(picked.groups).toEqual(EVERY);
    expect(picked.why[0]?.reason).toBe("not in the map");
  });

  test("a change to the selector script alone runs nothing", () => {
    expect(selectGroups(["scripts/evidence-select.mjs"]).groups).toEqual([]);
  });

  test("files for two screens run every group that shows them, in the map's order", () => {
    expect(
      selectGroups([
        "src/components/role/role-screen.tsx",
        "src/routes/_app/index.tsx",
      ]).groups,
    ).toEqual(["@landing", "@3a-role", "@3e-long-names"]);
  });
});

const editMap = (change) => {
  const after = structuredClone({ ...MAP });

  change(after);

  return mapEdit({ ...MAP }, after);
};

describe("a change to the map", () => {
  test("an edited group's globs choose only that group", () => {
    const edit = editMap((m) => {
      m.GROUPS["@vale"].push("src/components/landing/new.tsx");
    });

    expect(edit).toEqual({ groups: ["@vale"], everything: false });
  });

  test("an added group is chosen", () => {
    const edit = editMap((m) => {
      m.GROUPS["@new"] = ["e2e/new.shots.ts"];
    });

    expect(edit).toEqual({ groups: ["@new"], everything: false });
  });

  test("a removed group chooses nothing extra", () => {
    expect(
      editMap((m) => {
        delete m.GROUPS["@vale"];
      }),
    ).toEqual({ groups: [], everything: false });
  });

  test("an edit to the shared list chooses nothing on its own", () => {
    expect(
      editMap((m) => {
        m.ALL.push("src/new/**");
      }),
    ).toEqual({ groups: [], everything: false });
  });

  test("a group moved onto its own runners is chosen", () => {
    expect(
      editMap((m) => {
        m.GAME_GROUPS = m.GAME_GROUPS.filter((g) => g !== "@look-menu");
      }).groups,
    ).toEqual(["@look-menu"]);
  });

  test("a change to the widths runs every group", () => {
    expect(
      editMap((m) => {
        m.WIDTHS = [390];
      }),
    ).toEqual({ groups: EVERY, everything: true });
  });

  test("with no map at the base, every group is new", () => {
    expect(mapEdit(null, { ...MAP })).toEqual({
      groups: EVERY,
      everything: false,
    });
  });

  test("the map file chooses the groups its edit names, directly, beside other files", () => {
    const picked = selectGroups(
      ["e2e/evidence-map.ts", "src/components/table/played-cards.tsx"],
      undefined,
      { groups: ["@vale"], everything: false },
    );

    expect(picked.groups).toEqual(["@3c-quest", "@vale"]);
    expect(picked.direct).toEqual(["@3c-quest", "@vale"]);
    expect(picked.everything).toBeNull();
    expect(summarize(picked)).toContain(
      "- `e2e/evidence-map.ts`: `@vale` (its map entry changed or was added)",
    );
  });

  test("the map file runs every group when its old version was not compared", () => {
    const picked = selectGroups(["e2e/evidence-map.ts"]);

    expect(picked.groups).toEqual(EVERY);
    expect(picked.everything).toBe("e2e/evidence-map.ts");
  });

  test("an edit that removes a group alone runs nothing", () => {
    const picked = selectGroups(["e2e/evidence-map.ts"], undefined, {
      groups: [],
      everything: false,
    });

    expect(picked.groups).toEqual([]);
  });
});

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

  const walk = (suite, titles) => {
    for (const child of suite.suites ?? []) {
      walk(child, [...titles, child.title]);
    }

    for (const spec of suite.specs ?? []) {
      const groups = spec.tags.map((tag) => `@${tag}`);

      specs.push({
        test: `${spec.file}:${spec.line} ${spec.title}`,
        groups,
        grepTitle: ["", "screenshots", ...titles, spec.title, ...groups].join(
          " ",
        ),
      });
    }
  };

  walk(listed, []);

  return specs;
}

const SPECS = listShots();

const matching = (grep) =>
  SPECS.filter((s) => new RegExp(grep).test(s.grepTitle));

describe("the map and the shots tests", () => {
  const specs = SPECS;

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

describe("runnersFor", () => {
  const runners = runnersFor(EVERY);

  test("each game screen gets a runner per width, and the other screens share one", () => {
    expect(runners.map((r) => r.name)).toEqual([
      "pages",
      "3a-role-390",
      "3a-role-1440",
      "3b-vote-390",
      "3b-vote-1440",
      "3c-quest-390",
      "3c-quest-1440",
      "3e-long-names-390",
      "3e-long-names-1440",
      "4c-end-390",
      "4c-end-1440",
      "4c-end-more-390",
      "4c-end-more-1440",
      "4c-charm-390",
      "4c-charm-1440",
      "5c-lady-390",
      "5c-lady-1440",
      "200-figures-390",
      "200-figures-1440",
      "look-menu-390",
      "look-menu-1440",
      "199-lighting-390",
      "199-lighting-1440",
      "203-framing-390",
      "203-framing-1440",
      "7-timer-390",
      "7-timer-1440",
      "7-timeout-390",
      "7-timeout-1440",
      "201-finish-390",
      "201-finish-1440",
      "203-combined-390",
      "203-combined-1440",
      "203-combined-scene-390",
      "203-combined-scene-1440",
      "203-combined-motion-390",
      "203-combined-motion-1440",
    ]);
  });

  test("a 1440 game runner draws one page at a time, the others two", () => {
    expect(runners.filter((r) => r.workers === 1).map((r) => r.name)).toEqual(
      runners.filter((r) => r.name.endsWith("-1440")).map((r) => r.name),
    );
    expect(
      runners.filter((r) => r.workers !== 1).every((r) => r.workers === 2),
    ).toBe(true);
  });

  test("a runner's grep picks the same tests here as in Playwright", () => {
    const quest1440 = runners.find((r) => r.name === "3c-quest-1440");

    expect(matching(quest1440.grep).length).toBeGreaterThan(0);
    expect(listShots("--grep", quest1440.grep)).toEqual(
      matching(quest1440.grep),
    );
  });

  test("the runners together run every shots test exactly once", () => {
    const ran = runners.flatMap((r) => matching(r.grep));

    expect(ran.toSorted((a, b) => a.test.localeCompare(b.test))).toEqual(
      SPECS.toSorted((a, b) => a.test.localeCompare(b.test)),
    );
  });

  test("a runner is direct when one of its groups is", () => {
    const marked = runnersFor(EVERY, ["@199-lighting", "@landing"]);

    expect(marked.filter((r) => r.direct).map((r) => r.name)).toEqual([
      "pages",
      "199-lighting-390",
      "199-lighting-1440",
    ]);
    expect(runnersFor(EVERY).some((r) => r.direct)).toBe(false);
  });

  test("the figures run once, on their own runner at each width, direct when their spec changes", () => {
    const picked = selectGroups(["e2e/figures.shots.ts"]);

    expect(picked.groups).toEqual(["@200-figures"]);
    expect(picked.direct).toEqual(["@200-figures"]);
    expect(runnersFor(picked.groups, picked.direct)).toMatchObject([
      { name: "200-figures-390", workers: 2, direct: true },
      { name: "200-figures-1440", workers: 1, direct: true },
    ]);
    expect(
      runners
        .filter((r) =>
          matching(r.grep).some((s) => s.groups.includes("@200-figures")),
        )
        .map((r) => r.name),
    ).toEqual(["200-figures-390", "200-figures-1440"]);
  });

  test("the Vale's spec runs only its own screens, directly, on the pages runner at both widths", () => {
    const picked = selectGroups(["e2e/vale.shots.ts"]);
    const [runner, ...rest] = runnersFor(picked.groups, picked.direct);

    expect(picked.groups).toEqual(["@vale"]);
    expect(picked.direct).toEqual(["@vale"]);
    expect(rest).toEqual([]);
    expect(runner).toMatchObject({ name: "pages", direct: true });
    const vale = matching(runner?.grep ?? "");

    for (const width of [" 390 ", " 1440 "]) {
      expect(vale.filter((s) => s.grepTitle.includes(width))).toHaveLength(2);
    }
  });

  test("no group means no runner", () => {
    expect(runnersFor([])).toEqual([]);
  });
});

const git = (cwd, ...args) => execFileSync("git", args, { cwd });

describe("changedFiles", () => {
  test("lists both paths of a move, and names Git would quote, as they are", () => {
    const repo = mkdtempSync(path.join(tmpdir(), "evidence-select-"));

    git(repo, "init", "-q", "-b", "main");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "user.name", "test");
    mkdirSync(path.join(repo, "public"));
    writeFileSync(path.join(repo, "public", "icon.svg"), "<svg/>");
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "base");
    git(repo, "checkout", "-q", "-b", "change");

    mkdirSync(path.join(repo, "docs"));
    renameSync(
      path.join(repo, "public", "icon.svg"),
      path.join(repo, "docs", "icon.svg"),
    );
    mkdirSync(path.join(repo, "src", "components", "table"), {
      recursive: true,
    });
    writeFileSync(path.join(repo, "src/components/table/résumé.tsx"), "");
    writeFileSync(path.join(repo, "src/components/table/staged é.tsx"), "");
    git(repo, "add", "public", "docs", "src/components/table/staged é.tsx");
    git(repo, "commit", "-q", "-m", "move");

    expect(changedFiles("main", repo)).toEqual([
      "docs/icon.svg",
      "public/icon.svg",
      "src/components/table/résumé.tsx",
      "src/components/table/staged é.tsx",
    ]);
  });
});

describe("mapAt", () => {
  test("loads the map as it was at a revision, or nothing where it did not exist", async () => {
    const repo = mkdtempSync(path.join(tmpdir(), "evidence-map-at-"));

    git(repo, "init", "-q", "-b", "main");
    git(repo, "config", "user.email", "test@example.com");
    git(repo, "config", "user.name", "test");
    writeFileSync(path.join(repo, "README.md"), "");
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "empty");
    mkdirSync(path.join(repo, "e2e"));
    writeFileSync(
      path.join(repo, "e2e", "evidence-map.ts"),
      'export const GROUPS: Record<string, ReadonlyArray<string>> = { "@a": ["x"] };\n',
    );
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "map");

    expect(await mapAt("HEAD~1", repo)).toBeNull();
    expect((await mapAt("HEAD", repo))?.GROUPS).toEqual({ "@a": ["x"] });
  });
});
