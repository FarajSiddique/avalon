import { describe, expect, it } from "vitest";
import {
  judgePath,
  parseTailEvents,
  pathsToRemeasure,
  summarise,
  verdict,
} from "./cpu-stats.mjs";

const limits = { budgetMs: 10, minSamples: 10 };

function events(path, cpuTimes, outcome = "ok") {
  return cpuTimes.map((cpuTime, i) => ({
    path,
    cpuTime,
    outcome,
    timestamp: 1000 + i,
    colo: "IAD",
  }));
}

const warm = [3, 4, 5, 3, 6, 5, 4, 3, 5, 6, 4, 5, 3, 4, 5, 6, 7, 5, 4, 3];
const coldAfterDeploy = [...warm, 5, 22, 4, 27, 34, 5, 25, 6];
const prototypeArt = [
  21, 19, 23, 37, 40, 22, 18, 21, 25, 30, 20, 21, 42, 19, 22, 24, 26, 21, 20,
  23, 38, 21, 22, 9, 20, 21,
];

function served(cpuTime, headers) {
  return JSON.stringify({
    outcome: "ok",
    cpuTime,
    event: { request: { url: "https://avalononline.app/", headers } },
  });
}

describe("summarise", () => {
  it("gives nearest-rank percentiles", () => {
    expect(summarise([10, 1, 2, 3, 4, 5, 6, 7, 8, 9])).toEqual({
      count: 10,
      median: 5,
      p90: 9,
      max: 10,
    });
  });
  it("handles one sample", () => {
    expect(summarise([7])).toEqual({ count: 1, median: 7, p90: 7, max: 7 });
  });
  it("gives zeros for no samples", () => {
    expect(summarise([])).toEqual({ count: 0, median: 0, p90: 0, max: 0 });
  });
  it("does not change the list it was given", () => {
    const samples = [3, 1, 2];

    summarise(samples);
    expect(samples).toEqual([3, 1, 2]);
  });
});

describe("parseTailEvents", () => {
  it("reads objects printed back to back and skips non-request events", () => {
    const text = `{
  "outcome": "ok",
  "cpuTime": 3,
  "eventTimestamp": 1765817100000,
  "event": { "request": { "url": "https://x.workers.dev/room/ABCD?x=1", "cf": { "colo": "IAD" } } }
}
{ "outcome": "ok", "cpuTime": 1, "event": { "rpcMethod": "create" } }
{ "outcome": "exceededCpu", "cpuTime": 52, "event": { "request": { "url": "https://x.workers.dev/" } } }`;

    expect(parseTailEvents(text)).toEqual([
      {
        path: "/room/ABCD",
        cpuTime: 3,
        outcome: "ok",
        timestamp: 1_765_817_100_000,
        colo: "IAD",
      },
      {
        path: "/",
        cpuTime: 52,
        outcome: "exceededCpu",
        timestamp: 0,
        colo: "",
      },
    ]);
  });
  it("ignores a cut-off object at the end", () => {
    expect(parseTailEvents('{ "outcome": "ok", "cpuTi')).toEqual([]);
  });
  it("keeps only the check's own requests when given its tag", () => {
    const ownMsp = [
      7, 5, 5, 8, 3, 4, 10, 3, 4, 6, 9, 6, 6, 4, 4, 7, 4, 7, 5, 5, 4, 4, 3, 11,
      3, 6, 10, 2, 5, 3,
    ];
    const visitors = [17, 29, 28, 72, 4];
    const text = [
      ...ownMsp.map((cpuTime) => served(cpuTime, { "X-CPU-Check": "run-1" })),
      ...visitors.map((cpuTime) => served(cpuTime, {})),
    ].join("\n");

    expect(judgePath("/", parseTailEvents(text), limits).result).toBe(
      "over budget",
    );
    expect(
      judgePath("/", parseTailEvents(text, { tag: "run-1" }), limits).result,
    ).toBe("pass");
  });
});

describe("judgePath", () => {
  it("passes a warm run and keeps the samples in the order they ran", () => {
    const shuffled = events("/", [9, 2, 3]).map((event, i) => ({
      ...event,
      timestamp: [9030, 9010, 9020][i],
    }));
    const row = judgePath("/", [...events("/", warm), ...shuffled], limits);

    expect(row.result).toBe("pass");
    expect(row.series.slice(-3)).toEqual([2, 3, 9]);
    expect(row.colos).toEqual(["IAD"]);
  });
  it("calls the 15 Dec shape over budget: 28 samples, median 5 ms, a few at 22 to 34 ms", () => {
    const row = judgePath("/", events("/", coldAfterDeploy), limits);

    expect(row.stats).toEqual({ count: 28, median: 5, p90: 25, max: 34 });
    expect(row.result).toBe("over budget");
  });
  it("tolerates three slow samples in 30 but not four", () => {
    const three = [...warm, 4, 5, 4, 5, 4, 5, 4, 40, 40, 40];
    const four = [...warm, 4, 5, 4, 5, 4, 5, 40, 40, 40, 40];

    expect(judgePath("/", events("/", three), limits).result).toBe("pass");
    expect(judgePath("/", events("/", four), limits).result).toBe(
      "over budget",
    );
  });
  it("reports too few samples before anything else", () => {
    expect(judgePath("/", events("/", [50, 50]), limits).result).toBe(
      "too few samples",
    );
  });
  it("reports exceededCpu even when the 90th percentile is fine", () => {
    const row = judgePath(
      "/",
      [...events("/", warm), ...events("/", [12], "exceededCpu")],
      limits,
    );

    expect(row.result).toBe("exceeded CPU");
  });
  it("only counts events for its own path", () => {
    const row = judgePath(
      "/room/ZZZZ",
      [...events("/", prototypeArt), ...events("/room/ZZZZ", warm)],
      limits,
    );

    expect(row.result).toBe("pass");
    expect(row.stats.count).toBe(warm.length);
  });
});

describe("pathsToRemeasure", () => {
  it("re-measures only the paths over budget", () => {
    const rows = [
      judgePath("/", events("/", coldAfterDeploy), limits),
      judgePath("/room/ZZZZ", events("/room/ZZZZ", warm), limits),
    ];

    expect(pathsToRemeasure(rows)).toEqual(["/"]);
  });
  it("re-measures nothing once a round has a hard failure", () => {
    const rows = [
      judgePath("/", events("/", coldAfterDeploy), limits),
      judgePath("/room/ZZZZ", events("/room/ZZZZ", [3, 3]), limits),
    ];

    expect(pathsToRemeasure(rows)).toEqual([]);
  });
});

describe("verdict", () => {
  it("passes when the re-measure of a cold-start round is within budget", () => {
    const rounds = [
      [
        judgePath("/", events("/", coldAfterDeploy), limits),
        judgePath("/room/ZZZZ", events("/room/ZZZZ", warm), limits),
      ],
      [judgePath("/", events("/", warm), limits)],
    ];

    expect(verdict(rounds, limits)).toEqual({
      code: 0,
      message: "Every path is within the CPU budget.",
    });
  });
  it("fails a real regression, which is over budget in every round", () => {
    const rounds = [
      [judgePath("/", events("/", prototypeArt), limits)],
      [judgePath("/", events("/", prototypeArt), limits)],
    ];

    expect(verdict(rounds, limits)).toEqual({
      code: 1,
      message:
        "90th percentile over 10 ms in every round on: / (38 ms, then 38 ms).",
    });
  });
  it("fails on exceededCpu in an earlier round even if a later one passes", () => {
    const rounds = [
      [
        judgePath(
          "/",
          [...events("/", warm), ...events("/", [80], "exceededCpu")],
          limits,
        ),
      ],
      [judgePath("/", events("/", warm), limits)],
    ];

    expect(verdict(rounds, limits).code).toBe(1);
  });
  it("exits 2, never a pass, on too few samples", () => {
    const rounds = [[judgePath("/", events("/", [3, 3]), limits)]];

    expect(verdict(rounds, limits)).toEqual({
      code: 2,
      message:
        "Too few samples (fewer than 10) for: /. The tail may be sampling, or the token may lack tail access.",
    });
  });
});
