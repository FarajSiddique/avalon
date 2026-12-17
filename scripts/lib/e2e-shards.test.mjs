import { describe, expect, test } from "vitest";
import {
  durationsFromLogs,
  estimateFor,
  listedTests,
  parseShard,
  planShards,
  testListLine,
} from "./e2e-shards.mjs";

function spec(title) {
  return { title, tests: [{ projectName: "e2e" }] };
}

const report = {
  suites: [
    { file: "a.e2e.ts", specs: [spec("slow one"), spec("quick")] },
    {
      file: "b.e2e.ts",
      specs: [spec("top")],
      suites: [{ title: "group", specs: [spec("inner")] }],
    },
    { file: "c.e2e.ts", specs: [spec("slow two"), spec("slow three")] },
  ],
};

const durations = {
  "a.e2e.ts › slow one": 300,
  "a.e2e.ts › quick": 10,
  "b.e2e.ts › top": 20,
  "b.e2e.ts › group › inner": 30,
  "c.e2e.ts › slow two": 280,
};

describe("listedTests", () => {
  test("walks nested describes into a title path", () => {
    expect(listedTests(report).map((t) => [t.file, ...t.titles])).toEqual([
      ["a.e2e.ts", "slow one"],
      ["a.e2e.ts", "quick"],
      ["b.e2e.ts", "top"],
      ["b.e2e.ts", "group", "inner"],
      ["c.e2e.ts", "slow two"],
      ["c.e2e.ts", "slow three"],
    ]);
  });
});

describe("estimateFor", () => {
  test("an unmeasured test costs the median of the measured ones", () => {
    const estimate = estimateFor(durations);

    expect(estimate({ file: "c.e2e.ts", titles: ["slow three"] })).toBe(30);
  });
});

describe("planShards", () => {
  test("puts the slow tests in different shards and keeps file order inside each", () => {
    const shards = planShards(listedTests(report), durations, 2);

    expect(shards.map((s) => s.tests.map((t) => t.titles.at(-1)))).toEqual([
      ["slow one", "quick", "slow three"],
      ["top", "inner", "slow two"],
    ]);
    expect(shards.map((s) => s.seconds)).toEqual([340, 330]);
  });

  test("every test lands in exactly one shard", () => {
    const lines = listedTests(report).map(testListLine);
    const planned = planShards(listedTests(report), durations, 4)
      .flatMap((s) => s.tests)
      .map(testListLine);

    expect(planned.toSorted()).toEqual(lines.toSorted());
  });
});

describe("testListLine", () => {
  test("names the project, file and title path the way --test-list reads them", () => {
    expect(
      testListLine({
        project: "e2e",
        file: "b.e2e.ts",
        titles: ["group", "inner"],
      }),
    ).toBe("[e2e] › b.e2e.ts › group › inner");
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

function timerLine(seconds) {
  return `2026-12-17T18:12:07Z   \u001B[32m✓\u001B[39m   1 [e2e] › e2e/timer.e2e.ts:76:1 › a timer runs out @7-check-1 @7-check (${seconds})`;
}

describe("durationsFromLogs", () => {
  test("takes the median per test from list reporter lines, without tags or colours", () => {
    expect(
      durationsFromLogs([
        [timerLine("2.0m"), timerLine("90.5s")].join("\n"),
        [
          timerLine("100s"),
          "  ✓   2 [screenshots] › e2e/timer.shots.ts:9:1 › shot (5s)",
          "  ✓   3 [e2e] › e2e/quick.e2e.ts:1:1 › quick (800ms)",
        ].join("\n"),
      ]),
    ).toEqual({
      "quick.e2e.ts › quick": 1,
      "timer.e2e.ts › a timer runs out": 100,
    });
  });
});
