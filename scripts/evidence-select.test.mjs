import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  ALL,
  GAME_GROUPS,
  GROUPS,
  SHARED_RUNNERS,
  WIDTHS,
} from "../e2e/evidence-map.ts";
import {
  changedFiles,
  grepFor,
  mapAt,
  mapEdit,
  runnersFor,
  selectGroups,
  summarize,
} from "./evidence-select.mjs";
import { importGraph, reachedFrom, specifiersIn } from "./lib/import-graph.mjs";

const MAP = { ALL, GAME_GROUPS, GROUPS, SHARED_RUNNERS, WIDTHS };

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

  test("the canvas fixture used only by unit tests runs nothing", () => {
    expect(
      selectGroups(["src/components/three/test-canvas.ts"]).groups,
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

  test("every client hook runs every group, since the landing form and the live table reach almost every screen", () => {
    for (const file of [
      "src/client/use-hydrated.ts",
      "src/client/form-field.ts",
      "src/client/use-webgl-gate.ts",
      "src/client/use-wide.ts",
      "src/client/use-reduced-motion.ts",
      "src/client/use-hold-to-reveal.ts",
      "src/client/room-cues.ts",
    ]) {
      const picked = selectGroups([file]);

      expect(picked.groups).toEqual(EVERY);
      expect(picked.everything).toBe(file);
    }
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

  test("a new client file runs every group", () => {
    const file = "src/client/use-new-thing.ts";

    expect(selectGroups([file]).everything).toBe(file);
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
    ).toEqual(["@landing", "@3a-role", "@3e-long-names", "@203-framing"]);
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

  test("a group moved between shared runners chooses only that group", () => {
    const edit = editMap((m) => {
      m.SHARED_RUNNERS.scenes = m.SHARED_RUNNERS.scenes.filter(
        (g) => g !== "@vale",
      );
    });

    expect(edit).toEqual({ groups: ["@vale"], everything: false });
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

  test("a renamed group is chosen under its new name, on runners named after it", () => {
    const after = structuredClone({ ...MAP });

    after.GROUPS = Object.fromEntries(
      Object.entries(after.GROUPS).map(([name, globs]) => [
        name === "@look-menu"
          ? "@wardrobe"
          : name === "@vale"
            ? "@valley"
            : name,
        globs,
      ]),
    );
    after.GAME_GROUPS = after.GAME_GROUPS.map((g) =>
      g === "@look-menu" ? "@wardrobe" : g,
    );
    const edit = mapEdit({ ...MAP }, after);

    expect(edit).toEqual({
      groups: ["@wardrobe", "@valley"],
      everything: false,
    });
    const picked = selectGroups(
      ["e2e/evidence-map.ts"],
      { all: after.ALL, groups: after.GROUPS },
      edit,
    );

    expect(picked.groups).toEqual(["@wardrobe", "@valley"]);
    expect(
      runnersFor(picked.groups, picked.direct, {
        gameGroups: after.GAME_GROUPS,
      }).map(({ name, grep }) => [name, grep]),
    ).toEqual([
      ["pages", String.raw`(@valley)(?=\s|$)`],
      ["wardrobe-390", String.raw`^(?=.* 390 )(?=.*@wardrobe(?:\s|$))`],
      ["wardrobe-1440", String.raw`^(?=.* 1440 )(?=.*@wardrobe(?:\s|$))`],
    ]);
  });

  test("a group moved off its own runners lands on the shared pages runner", () => {
    const after = structuredClone({ ...MAP });

    after.GAME_GROUPS = after.GAME_GROUPS.filter((g) => g !== "@look-menu");
    const edit = mapEdit({ ...MAP }, after);

    expect(edit).toEqual({ groups: ["@look-menu"], everything: false });
    expect(
      runnersFor(edit.groups, edit.groups, {
        gameGroups: after.GAME_GROUPS,
      }).map(({ name, grep, direct }) => [name, grep, direct]),
    ).toEqual([["pages", String.raw`(@look-menu)(?=\s|$)`, true]]);
  });

  test("a group moved onto its own runners gets one per width", () => {
    const after = structuredClone({ ...MAP });

    after.GAME_GROUPS = [...after.GAME_GROUPS, "@vale"];
    const edit = mapEdit({ ...MAP }, after);

    expect(edit).toEqual({ groups: ["@vale"], everything: false });
    expect(
      runnersFor(edit.groups, edit.groups, {
        gameGroups: after.GAME_GROUPS,
      }).map(({ name, grep, workers }) => [name, grep, workers]),
    ).toEqual([
      ["vale-390", String.raw`^(?=.* 390 )(?=.*@vale(?:\s|$))`, 2],
      ["vale-1440", String.raw`^(?=.* 1440 )(?=.*@vale(?:\s|$))`, 1],
    ]);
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

  test("a file the base map shared with every screen still runs every group after the PR drops it", () => {
    const head = { all: ALL, groups: GROUPS };
    const before = { all: [...ALL, "e2e/old-helper.ts"], groups: GROUPS };
    const edit = { groups: [], everything: false };

    expect(
      selectGroups(["e2e/evidence-map.ts", "e2e/old-helper.ts"], head, edit)
        .groups,
    ).toEqual([]);
    const picked = selectGroups(
      ["e2e/evidence-map.ts", "e2e/old-helper.ts"],
      { ...head, before },
      edit,
    );

    expect(picked.groups).toEqual(EVERY);
    expect(picked.everything).toBe("e2e/old-helper.ts");
  });

  test("a file a group listed at the base still runs that group after the PR drops the glob", () => {
    const before = {
      all: ALL,
      groups: { ...GROUPS, "@vale": [...GROUPS["@vale"], "e2e/old-vale.ts"] },
    };
    const picked = selectGroups(
      ["e2e/old-vale.ts"],
      { all: ALL, groups: GROUPS, before },
      { groups: [], everything: false },
    );

    expect(picked.groups).toEqual(["@vale"]);
    expect(picked.direct).toEqual(["@vale"]);
  });

  test("the selector stays exempt even where the base map shared it", () => {
    const before = {
      all: [...ALL, "scripts/evidence-select.mjs"],
      groups: GROUPS,
    };

    expect(
      selectGroups(
        ["scripts/evidence-select.mjs"],
        { all: ALL, groups: GROUPS, before },
        { groups: [], everything: false },
      ).groups,
    ).toEqual([]);
  });

  test("an unknown map that runs every group marks only the groups other files map to as direct", () => {
    const picked = selectGroups(["e2e/evidence-map.ts", "e2e/vale.shots.ts"]);

    expect(picked.groups).toEqual(EVERY);
    expect(picked.direct).toEqual(["@vale"]);
  });

  test("a removed group's spec, retagged and changed with its fixture, runs every group", () => {
    const { "@8-recovery": _, ...kept } = GROUPS;
    const edit = mapEdit(MAP, { ...MAP, GROUPS: kept });
    const head = { all: ALL, groups: kept };
    const picked = selectGroups(
      [
        "e2e/evidence-map.ts",
        "e2e/recovery.shots.ts",
        "src/components/table/table-fixtures.ts",
      ],
      { ...head, before: { all: ALL, groups: GROUPS } },
      edit,
    );

    expect(edit).toEqual({ groups: [], everything: false });
    expect(picked.groups).toEqual(Object.keys(kept));
    expect(picked.everything).toBe("e2e/recovery.shots.ts");
    expect(
      picked.why.find((w) => w.file === "e2e/recovery.shots.ts")?.reason,
    ).toBe("its group left the map");
  });

  test("a file only a removed group listed runs every group", () => {
    const { "@stats": _, ...kept } = GROUPS;
    const picked = selectGroups(
      ["e2e/evidence-map.ts", "e2e/scene-stats.ts"],
      { all: ALL, groups: kept, before: { all: ALL, groups: GROUPS } },
      { groups: [], everything: false },
    );

    expect(picked.groups).toEqual(Object.keys(kept));
    expect(picked.everything).toBe("e2e/scene-stats.ts");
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
        file: `e2e/${path.basename(spec.file)}`,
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

  test("each shots spec selects every group it declares", () => {
    const files = [...new Set(specs.map((s) => s.file))];
    const missed = files.flatMap((file) => {
      const chosen = new Set(selectGroups([file]).groups);

      return specs
        .filter((s) => s.file === file)
        .flatMap((s) => s.groups)
        .filter((g) => !chosen.has(g))
        .map((g) => `${file} ${g}`);
    });

    expect(files).toContain("e2e/framing.shots.ts");
    expect([...new Set(missed)]).toEqual([]);
  });

  test("a shots spec no group lists runs every group", () => {
    const picked = selectGroups(["e2e/new-screen.shots.ts"]);

    expect(picked.groups).toEqual(EVERY);
    expect(picked.everything).toBe("e2e/new-screen.shots.ts");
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

  test("each game screen gets a runner per width, and the other screens share a few", () => {
    expect(runners.map((r) => r.name)).toEqual([
      "pages",
      "scenes",
      "end-game",
      "6d-watch",
      "6e-watch-game",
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

  test("the Vale's spec runs only its own screens, directly, on the scenes runner at both widths", () => {
    const picked = selectGroups(["e2e/vale.shots.ts"]);
    const [runner, ...rest] = runnersFor(picked.groups, picked.direct);

    expect(picked.groups).toEqual(["@vale"]);
    expect(picked.direct).toEqual(["@vale"]);
    expect(rest).toEqual([]);
    expect(runner).toMatchObject({ name: "scenes", direct: true });
    const vale = matching(runner?.grep ?? "");

    for (const width of [" 390 ", " 1440 "]) {
      expect(vale.filter((s) => s.grepTitle.includes(width))).toHaveLength(2);
    }
  });

  test("a change to the shared frame helper runs every screenshot group that waits on frames", () => {
    expect(selectGroups(["e2e/frames.ts"]).groups).toEqual([
      "@landing",
      "@room",
      "@end-game",
      "@3b-vote",
      "@4c-end",
      "@4c-end-more",
      "@4c-charm",
      "@200-figures",
      "@vale",
      "@199-lighting",
      "@203-combined",
      "@203-combined-scene",
      "@203-combined-motion",
    ]);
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

const LAYOUTS = [
  "src/router.tsx",
  "src/routes/__root.tsx",
  "src/routes/_app/route.tsx",
];
const LANDING_PAGE = "src/routes/_app/index.tsx";
const ROOM_PAGE = "src/routes/_app/room.$code.tsx";
const WATCH_PAGE = "src/routes/_app/room.$code_.watch.tsx";
const BOTH_PAGES = [...LAYOUTS, LANDING_PAGE, ROOM_PAGE];
const ROOM_ONLY = [...LAYOUTS, ROOM_PAGE];

const FILMS_LANDING = ["@landing", "@203-framing"];

const PAGES_SHOWN = {
  "@landing": BOTH_PAGES,
  "@room": BOTH_PAGES,
  "@end-game": [...BOTH_PAGES, WATCH_PAGE],
  "@6d-watch": [...BOTH_PAGES, WATCH_PAGE],
  "@6e-watch-game": [...BOTH_PAGES, WATCH_PAGE],
  "@6f-controller": [...BOTH_PAGES, WATCH_PAGE],
  "@3a-role": BOTH_PAGES,
  "@3b-vote": BOTH_PAGES,
  "@3c-quest": BOTH_PAGES,
  "@3d-ten": BOTH_PAGES,
  "@3e-long-names": BOTH_PAGES,
  "@4c-end": BOTH_PAGES,
  "@4c-end-more": BOTH_PAGES,
  "@4c-charm": BOTH_PAGES,
  "@5c-lady": BOTH_PAGES,
  "@200-figures": BOTH_PAGES,
  "@look-menu": BOTH_PAGES,
  "@vale": BOTH_PAGES,
  "@stats": BOTH_PAGES,
  "@8-recovery": ROOM_ONLY,
  "@199-lighting": BOTH_PAGES,
  "@203-framing": BOTH_PAGES,
  "@7-timer": BOTH_PAGES,
  "@7-timeout": BOTH_PAGES,
  "@201-finish": BOTH_PAGES,
  "@203-combined": BOTH_PAGES,
  "@203-combined-scene": BOTH_PAGES,
  "@203-combined-motion": BOTH_PAGES,
};

describe("the import scanner", () => {
  test("reads every module form, backtick dynamic imports and query suffixes included", () => {
    expect(
      specifiersIn(
        "a.tsx",
        [
          'import a from "./a?url";',
          "const b = import(`./b`);",
          'export * from "./c";',
          'import type { D } from "./d";',
          'import "./e.css";',
          'const f = await import("./f");',
          "// import g from './g';",
        ].join("\n"),
      ),
    ).toEqual(["./a?url", "./b", "./c", "./d", "./e.css", "./f"]);
  });

  test("reads every CSS @import form and skips commented ones", () => {
    expect(
      specifiersIn(
        "a.css",
        [
          '@import "./a.css";',
          "@import './b.css' layer(base);",
          "@import url(./c.css);",
          '@import url( "./d.css" ) screen;',
          "@import url('./e.css');",
          '/* @import "./f.css"; */',
          '@import "tailwindcss";',
        ].join("\n"),
      ),
    ).toEqual([
      "./a.css",
      "./b.css",
      "./c.css",
      "./d.css",
      "./e.css",
      "tailwindcss",
    ]);
  });

  test("resolves query suffixes and CSS imports to files in the graph", () => {
    const root = mkdtempSync(path.join(tmpdir(), "import-graph-"));

    const write = (file, text) => {
      mkdirSync(path.join(root, path.dirname(file)), { recursive: true });
      writeFileSync(path.join(root, file), text);
    };

    write(
      "src/routes/root.tsx",
      'import css from "../styles/app.css?url";\nconst m = import(`@/client/late`);\n',
    );
    write("src/styles/app.css", '@import url("./tokens.css");\n');
    write("src/styles/tokens.css", "");
    write("src/client/late.ts", "");

    const graph = importGraph(root);

    expect(
      [...reachedFrom(graph, ["src/routes/root.tsx"])].toSorted((a, b) =>
        a.localeCompare(b),
      ),
    ).toEqual([
      "src/client/late.ts",
      "src/routes/root.tsx",
      "src/styles/app.css",
      "src/styles/tokens.css",
    ]);
  });
});

describe("the client files and the screens that import them", () => {
  const graph = importGraph();
  const reached = Object.fromEntries(
    Object.entries(PAGES_SHOWN).map(([group, pages]) => [
      group,
      reachedFrom(graph, pages, (file) => file === "src/routeTree.gen.ts"),
    ]),
  );

  test("every group says which pages its shots open", () => {
    expect(Object.keys(PAGES_SHOWN).toSorted()).toEqual(EVERY.toSorted());

    for (const page of BOTH_PAGES) {
      expect(graph.has(page)).toBe(true);
    }

    expect(reached["@203-combined"].has("src/client/use-wide.ts")).toBe(true);
    expect(reached["@stats"].has("src/client/use-hydrated.ts")).toBe(true);
    expect(reached["@stats"].has("src/client/room-client.ts")).toBe(true);
    expect(reached["@8-recovery"].has("src/styles/tokens.css")).toBe(true);
  });

  test("a client file runs every group whose pages import it, directly or through other files", () => {
    const clientFiles = [...graph.keys()].filter((file) =>
      file.startsWith("src/client/"),
    );
    const missed = clientFiles.flatMap((file) => {
      const chosen = new Set(selectGroups([file]).groups);

      return EVERY.filter((g) => reached[g].has(file) && !chosen.has(g)).map(
        (g) => `${file} ${g}`,
      );
    });

    expect(clientFiles.length).toBeGreaterThan(0);
    expect(missed).toEqual([]);
  });

  test("a landing component runs every group that films the landing page", () => {
    const fromLanding = reachedFrom(graph, [LANDING_PAGE]);
    const landingFiles = [...graph.keys()].filter(
      (file) =>
        file.startsWith("src/components/landing/") && fromLanding.has(file),
    );
    const missed = landingFiles.flatMap((file) => {
      const chosen = new Set(selectGroups([file]).groups);

      return FILMS_LANDING.flatMap((g) =>
        chosen.has(g) ? [] : [`${file} ${g}`],
      );
    });

    expect(landingFiles).toContain("src/components/landing/start-form.tsx");
    expect(missed).toEqual([]);
  });
});

function commandLine({ base, change, baseRef = "main", setup = () => {} }) {
  const repo = mkdtempSync(path.join(tmpdir(), "evidence-cli-"));
  const output = path.join(repo, "github-output");

  const write = (files) => {
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(path.join(repo, path.dirname(file)), { recursive: true });
      writeFileSync(path.join(repo, file), text);
    }
  };

  git(repo, "init", "-q", "-b", "main");
  git(repo, "config", "user.email", "test@example.com");
  git(repo, "config", "user.name", "test");
  write(base);
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "base");
  git(repo, "checkout", "-q", "-b", "change");
  write(change);
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "change");
  setup(repo);
  writeFileSync(output, "");

  const run = spawnSync(
    process.execPath,
    [path.resolve("scripts/evidence-select.mjs"), "--base", baseRef],
    {
      cwd: repo,
      encoding: "utf8",
      env: { ...process.env, GITHUB_OUTPUT: output },
    },
  );

  return { run, written: readFileSync(output, "utf8"), repo };
}

describe("the command line", () => {
  test("a base map that cannot be loaded still writes the matrix, with every group, direct only where a file maps", () => {
    const { run, written } = commandLine({
      base: {
        "e2e/groups.ts": 'export const NAMES = ["@a"];\n',
        "e2e/evidence-map.ts":
          'import { NAMES } from "./groups.ts";\nexport const GROUPS = { [NAMES[0]]: ["x"] };\n',
      },
      change: {
        "e2e/evidence-map.ts": 'export const GROUPS = { "@a": ["y"] };\n',
        "e2e/vale.shots.ts": "",
      },
    });

    expect(run.status, run.stderr).toBe(0);
    expect(run.stderr).toContain("Could not compare e2e/evidence-map.ts");
    expect(written).toContain(`grep=${grepFor(EVERY)}\n`);
    expect(written).toContain(
      `runners=${JSON.stringify(runnersFor(EVERY, ["@vale"]))}\n`,
    );
  });

  test("a helper dropped from the shared list and changed in the same PR runs every group", () => {
    const { run, written } = commandLine({
      base: {
        "e2e/evidence-map.ts": `export const ALL = ["e2e/old-helper.ts"];\nexport const GROUPS = ${JSON.stringify(GROUPS)};\nexport const GAME_GROUPS = ${JSON.stringify(GAME_GROUPS)};\nexport const WIDTHS = ${JSON.stringify(WIDTHS)};\n`,
        "e2e/old-helper.ts": "",
      },
      change: {
        "e2e/evidence-map.ts": "",
        "e2e/old-helper.ts": "export {};\n",
      },
    });

    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain(
      "Every group ran: `e2e/old-helper.ts` shared by every screen.",
    );
    expect(written).toContain(`grep=${grepFor(EVERY)}\n`);
  });

  test("a base with no history in common still writes the matrix, with every group and none direct", () => {
    const { run, written } = commandLine({
      base: { "README.md": "" },
      change: { "e2e/vale.shots.ts": "" },
      baseRef: "unrelated",
      setup: (repo) => {
        git(repo, "checkout", "-q", "--orphan", "unrelated");
        git(repo, "commit", "-q", "--allow-empty", "-m", "unrelated");
        git(repo, "checkout", "-q", "change");
      },
    });

    expect(run.status, run.stderr).toBe(0);
    expect(run.stderr).toContain("Git could not list the changed files");
    expect(run.stdout).toContain(
      "Every group ran: Git could not list the changed files.",
    );
    expect(written).toContain(`grep=${grepFor(EVERY)}\n`);
    expect(written).toContain(
      `runners=${JSON.stringify(runnersFor(EVERY, []))}\n`,
    );
  });
});
