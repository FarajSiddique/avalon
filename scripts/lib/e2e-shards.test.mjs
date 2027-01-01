import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  currentDurations,
  durationsFromRuns,
  estimateFor,
  fileFilter,
  keptApart,
  listedTests,
  parseArgs,
  parseShard,
  planProblems,
  planShards,
  selectionProblems,
} from "./e2e-shards.mjs";

function spec(id, title) {
  return { id, title, tests: [{ projectName: "e2e" }] };
}

const report = {
  suites: [
    { file: "a.e2e.ts", specs: [spec("a1", "slow one"), spec("a2", "quick")] },
    {
      file: "b.e2e.ts",
      specs: [spec("b1", "reconnect")],
      suites: [
        { title: "reconnect", specs: [spec("b2", "after a drop")] },
        { title: "", specs: [spec("b3", "in an unnamed group")] },
        { title: "x", specs: [spec("b4", "a › in the title")] },
      ],
    },
    {
      file: "c.e2e.ts",
      specs: [spec("c1", "slow two"), spec("c2", "slow three")],
    },
    {
      file: "vote.e2e.ts",
      specs: [spec("v1", "serial first"), spec("v2", "serial second")],
    },
  ],
};

const durations = {
  "a.e2e.ts": 310,
  "b.e2e.ts": 50,
  "c.e2e.ts": 280,
};

const tests = listedTests(report);

const mostTestSecondsPerShard = 1000;

function readText(path) {
  return readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
}

function ciShards() {
  const matrix = /^ +shard: \[([\d, ]+)\]$/m.exec(
    readText(".github/workflows/ci.yml"),
  );
  const measured = JSON.parse(readText("e2e/durations.json"));
  const files = readdirSync(new URL("../../e2e", import.meta.url), {
    recursive: true,
  })
    .filter((file) => file.endsWith(".e2e.ts"))
    .toSorted()
    .map((file) => ({ id: `e2e:${file}`, file }));

  return planShards(files, measured, matrix[1].split(",").length);
}

function shardOf(shards, id) {
  return shards.findIndex((shard) => shard.tests.some((t) => t.id === id));
}

describe("listedTests", () => {
  test("names each test by its project and Playwright id, whatever its title", () => {
    expect(tests.map((t) => `${t.file} ${t.id}`)).toEqual([
      "a.e2e.ts e2e:a1",
      "a.e2e.ts e2e:a2",
      "b.e2e.ts e2e:b1",
      "b.e2e.ts e2e:b2",
      "b.e2e.ts e2e:b3",
      "b.e2e.ts e2e:b4",
      "c.e2e.ts e2e:c1",
      "c.e2e.ts e2e:c2",
      "vote.e2e.ts e2e:v1",
      "vote.e2e.ts e2e:v2",
    ]);
  });
});

describe("estimateFor", () => {
  test("an unmeasured file costs the median of the measured ones", () => {
    expect(estimateFor(durations)("vote.e2e.ts")).toBe(280);
  });
});

describe("planShards", () => {
  test("deals whole files, slowest first, and keeps file order inside each shard", () => {
    const shards = planShards(tests, durations, 2);

    expect(shards.map((s) => s.files)).toEqual([
      ["a.e2e.ts", "b.e2e.ts"],
      ["c.e2e.ts", "vote.e2e.ts"],
    ]);
    expect(shards.map((s) => s.seconds)).toEqual([360, 560]);
  });

  test("every test lands in exactly one shard", () => {
    expect(planProblems(tests, planShards(tests, durations, 3))).toEqual([]);
  });

  test("tests in an unnamed describe or with › in the title are planned", () => {
    const shards = planShards(tests, durations, 4);

    expect(shardOf(shards, "e2e:b3")).toBeGreaterThanOrEqual(0);
    expect(shardOf(shards, "e2e:b4")).toBe(shardOf(shards, "e2e:b1"));
  });

  test("a top-level test and a describe of the same name run in one shard, once each", () => {
    const shards = planShards(tests, durations, 4);
    const all = shards.flatMap((s) => s.tests.map((t) => t.id));

    expect(shardOf(shards, "e2e:b1")).toBe(shardOf(shards, "e2e:b2"));
    expect(all.filter((id) => id === "e2e:b2")).toHaveLength(1);
  });

  test("a serial file stays in one shard", () => {
    const shards = planShards(tests, durations, 4);

    expect(shardOf(shards, "e2e:v1")).toBe(shardOf(shards, "e2e:v2"));
  });

  test("files kept apart never share a shard, even when that shard is lightest", () => {
    const together = planShards(tests, durations, 2, []);
    const apart = planShards(tests, durations, 2, [
      ["c.e2e.ts", "vote.e2e.ts"],
    ]);

    expect(shardOf(together, "e2e:c1")).toBe(shardOf(together, "e2e:v1"));
    expect(shardOf(apart, "e2e:c1")).not.toBe(shardOf(apart, "e2e:v1"));
    expect(planProblems(tests, apart)).toEqual([]);
  });

  test("the 10-seat scene cost and the timed vote games get their own CI shards", () => {
    const shards = ciShards();
    const shardOfFile = (file) =>
      shards.findIndex((shard) => shard.files.includes(file));

    expect(keptApart).toContainEqual(["scene-cost.e2e.ts", "vote.e2e.ts"]);
    expect(shardOfFile("scene-cost.e2e.ts")).not.toBe(
      shardOfFile("vote.e2e.ts"),
    );
  });

  test("every CI shard has room before the job's 15 minute limit; add a shard when this fails", () => {
    for (const shard of ciShards()) {
      expect(shard.seconds).toBeLessThanOrEqual(mostTestSecondsPerShard);
    }
  });

  test("one shard still runs files that are kept apart", () => {
    const [only] = planShards(tests, durations, 1, [
      ["c.e2e.ts", "vote.e2e.ts"],
    ]);

    expect(only.files).toContain("c.e2e.ts");
    expect(only.files).toContain("vote.e2e.ts");
  });

  test("more shards than files leaves a shard empty rather than splitting one", () => {
    const shards = planShards(tests, durations, 5);

    expect(shards.filter((s) => s.tests.length === 0)).toHaveLength(1);
  });
});

describe("selectionProblems", () => {
  const expected = [
    { id: "e2e:a1", file: "a.e2e.ts" },
    { id: "e2e:a2", file: "a.e2e.ts" },
  ];

  test("an exact selection has no problems", () => {
    expect(selectionProblems(expected, [...expected].reverse())).toEqual([]);
  });

  test("names a missing, an extra and a doubled test", () => {
    expect(
      selectionProblems(expected, [
        expected[0],
        expected[0],
        { id: "e2e:z", file: "z.e2e.ts" },
      ]),
    ).toEqual([
      "missing e2e:a2",
      "selected 2 times: e2e:a1",
      "not planned for this shard: e2e:z",
    ]);
  });

  test("a plan with no tests at all selects nothing and reports nothing", () => {
    expect(selectionProblems([], [])).toEqual([]);
  });
});

function matcher(filter) {
  const [, source] = /^\/(.*)\/$/.exec(filter);

  return new RegExp(source);
}

describe("fileFilter", () => {
  test("matches only that file under the test folder", () => {
    const vote = matcher(fileFilter("/repo/e2e", "vote.e2e.ts"));

    expect(vote.test("/repo/e2e/vote.e2e.ts")).toBe(true);
    expect(vote.test("/repo/e2e/timed-vote.e2e.ts")).toBe(false);
    expect(vote.test("/repo/e2e/vote.e2e.tsx")).toBe(false);
    expect(vote.test("/repo/e2e/voteXe2e.ts")).toBe(false);
    expect(vote.test("/other/repo/e2e/vote.e2e.ts")).toBe(false);
  });
});

describe("parseArgs", () => {
  test("forwards options that do not change the selection", () => {
    expect(
      parseArgs([
        "--workers=2",
        "--reporter=list",
        "--trace=on",
        "--output=out",
        "--headed",
        "--forbid-only",
        "--fail-on-flaky-tests",
        "--quiet",
        "--list",
      ]),
    ).toEqual({
      list: true,
      allowEmpty: false,
      forwarded: [
        "--workers=2",
        "--reporter=list",
        "--trace=on",
        "--output=out",
        "--headed",
        "--forbid-only",
        "--fail-on-flaky-tests",
        "--quiet",
      ],
    });
  });

  test.each(["--workers", "--reporter", "--workers=", "--trace"])(
    "wants %s with an explicit =value",
    (arg) => {
      expect(() => parseArgs([arg, "2"])).toThrow(/=value/);
    },
  );

  test("reads --allow-empty as its own", () => {
    expect(parseArgs(["--allow-empty"]).allowEmpty).toBe(true);
  });

  test.each([
    "--shard=1/4",
    "--grep=vote",
    "--grep-invert=vote",
    "-g",
    "--test-list=tests.txt",
    "--project=screenshots",
    "--last-failed",
    "--only-changed",
    "--shuffle",
    "--shuffle=42",
    "--repeat-each=2",
    "-Gcontext-loss",
    "-j2",
    "--retries=1",
    "--timeout=0",
    "--max-failures=1",
    "-x",
    "--headed=true",
    "--update-snapshots",
    "vote.e2e.ts",
    "2",
  ])("refuses %s", (arg) => {
    expect(() => parseArgs([arg])).toThrow();
  });
});

describe("parseShard", () => {
  test("reads N/M", () => {
    expect(parseShard("3/4")).toEqual({ current: 3, total: 4 });
  });

  test.each(["0/4", "5/4", "4", undefined])("refuses %s", (value) => {
    expect(() => parseShard(value)).toThrow();
  });
});

function line(file, title, seconds) {
  return `2026-12-17T18:12:07Z   \u001B[32m✓\u001B[39m   1 [e2e] › e2e/${file}:76:1 › ${title} (${seconds})`;
}

describe("durationsFromRuns", () => {
  test("sums each file across a run's shards, then takes the median over runs", () => {
    expect(
      durationsFromRuns([
        [
          line("timer.e2e.ts", "a timer runs out @7-check-1", "2.0m"),
          line("timer.e2e.ts", "no timer bar", "10s"),
        ],
        [
          [
            line("timer.e2e.ts", "a timer runs out @7-check-1", "90.5s"),
            "  ✓   2 [screenshots] › e2e/timer.shots.ts:9:1 › shot (5s)",
          ].join("\n"),
          line("timer.e2e.ts", "no timer bar", "9.5s"),
        ],
        [line("quick.e2e.ts", "quick", "800ms")],
      ]),
    ).toEqual({ "quick.e2e.ts": 1, "timer.e2e.ts": 115 });
  });

  test("a test whose declared title holds a tag still counts", () => {
    expect(
      durationsFromRuns([
        [
          line(
            "big-screen-game.e2e.ts",
            "the big screen @6-check-9 shows the table",
            "30s",
          ),
        ],
      ]),
    ).toEqual({ "big-screen-game.e2e.ts": 30 });
  });
});

describe("currentDurations", () => {
  test("keeps only files that still exist", () => {
    expect(
      currentDurations({ "a.e2e.ts": 3, "gone.e2e.ts": 4 }, ["a.e2e.ts"]),
    ).toEqual({ "a.e2e.ts": 3 });
  });

  test("refuses to write when nothing was measured", () => {
    expect(() => currentDurations({}, ["a.e2e.ts"])).toThrow();
  });
});
