import { afterEach, describe, expect, it } from "vitest";
import {
  createFrameSampler,
  gpuName,
  openSceneStats,
  percentile,
  sceneStatsStore,
  statsRequested,
  type RenderInfo,
} from "./scene-stats";

function fakeInfo(): RenderInfo & { resets: number } {
  const info = {
    autoReset: true,
    resets: 0,
    render: { calls: 0, triangles: 0 },
    memory: { geometries: 12, textures: 4 },
    programs: ["a", "b", "c"],
    reset() {
      info.resets += 1;
      info.render.calls = 0;
      info.render.triangles = 0;
    },
  };

  return info;
}

function clock(...times: Array<number>) {
  const queue = [...times];

  return () => queue.shift() ?? 0;
}

afterEach(() => {
  sceneStatsStore.setState({
    enabled: false,
    profile: null,
    snapshot: null,
    longTask: null,
  });
});

describe("statsRequested", () => {
  it("is on only for stats=1", () => {
    expect(statsRequested("?stats=1")).toBe(true);
    expect(statsRequested("?a=2&stats=1")).toBe(true);
    expect(statsRequested("")).toBe(false);
    expect(statsRequested("?stats=0")).toBe(false);
    expect(statsRequested("?stats")).toBe(false);
  });
});

describe("percentile", () => {
  it("uses the nearest rank", () => {
    const values = [5, 1, 4, 2, 3, 10, 9, 8, 7, 6];

    expect(percentile(values, 50)).toBe(5);
    expect(percentile(values, 95)).toBe(10);
    expect(percentile([], 50)).toBe(0);
    expect(percentile([7], 95)).toBe(7);
  });
});

describe("createFrameSampler", () => {
  const counts = {
    calls: 200,
    triangles: 31_000,
    geometries: 1,
    textures: 2,
    programs: 3,
  };

  it("keeps the longest frame after it leaves the window", () => {
    const sample = createFrameSampler(3);

    sample(counts, 40, 1.5);
    sample(counts, 10, 1.5);
    sample(counts, 12, 1.5);
    const last = sample(counts, 14, 1.5);

    expect(last).toMatchObject({ ...counts, frames: 4, dpr: 1.5, max: 40 });
    expect(last.p50).toBe(12);
    expect(last.p95).toBe(14);
  });
});

describe("gpuName", () => {
  it("prefers the unmasked renderer", () => {
    const gl = {
      RENDERER: 1,
      getExtension: () => ({}),
      getParameter: (name: number) =>
        name === 37_446 ? "ANGLE (Apple, ANGLE Metal Renderer)" : "WebKit",
    };

    expect(gpuName(gl)).toBe("ANGLE (Apple, ANGLE Metal Renderer)");
  });

  it("falls back to the plain renderer, then unknown", () => {
    const plain = {
      RENDERER: 1,
      getExtension: () => null,
      getParameter: () => "WebKit WebGL",
    };
    const none = { ...plain, getParameter: () => null };

    expect(gpuName(plain)).toBe("WebKit WebGL");
    expect(gpuName(none)).toBe("unknown");
  });
});

describe("openSceneStats", () => {
  it("counts one composited frame across every pass", () => {
    const info = fakeInfo();
    const published: Array<string> = [];
    const stats = openSceneStats({
      info,
      gpu: "Test GPU",
      tier: "standard",
      publish: (json) => published.push(json),
      now: clock(100, 110, 130),
    });

    expect(info.autoReset).toBe(false);

    stats.render(
      () => {
        info.render.calls += 150;
        info.render.triangles += 30_000;
        info.render.calls += 6;
        info.render.triangles += 6;
      },
      1.5,
      null,
    );

    const snapshot = JSON.parse(published[0] ?? "{}");

    expect(info.resets).toBe(1);
    expect(snapshot).toMatchObject({
      calls: 156,
      triangles: 30_006,
      geometries: 12,
      textures: 4,
      programs: 3,
      dpr: 1.5,
      p50: 20,
    });
    expect(sceneStatsStore.getState()).toMatchObject({
      enabled: true,
      profile: { gpu: "Test GPU", tier: "standard", buildMs: 30 },
      snapshot: { calls: 156 },
    });

    stats.close();
    expect(info.autoReset).toBe(true);
    expect(sceneStatsStore.getState().enabled).toBe(false);
  });

  it("publishes every still render but throttles the loop", () => {
    const info = fakeInfo();
    const published: Array<string> = [];
    const stats = openSceneStats({
      info,
      gpu: "g",
      tier: "high",
      publish: (json) => published.push(json),
      now: clock(0, 0, 1, 10, 11, 20, 21, 30, 31, 300, 301),
    });

    stats.render(() => {}, 1, null);
    stats.render(() => {}, 1, 16);
    stats.render(() => {}, 1, 16);
    stats.render(() => {}, 1, null);
    stats.render(() => {}, 1, 16);

    expect(published).toHaveLength(3);
    stats.close();
  });

  it("reports the most draw calls and the most triangles since the last readout", () => {
    const info = fakeInfo();
    const published: Array<string> = [];
    const stats = openSceneStats({
      info,
      gpu: "g",
      tier: "high",
      publish: (json) => published.push(json),
      now: clock(0, 0, 1, 10, 11, 20, 21, 300, 301, 310, 311, 600, 601),
    });

    const draw =
      (calls: number, triangles = calls * 10) =>
      () => {
        info.render.calls = calls;
        info.render.triangles = triangles;
      };

    stats.render(draw(100), 1, null);
    stats.render(draw(340), 1, 16);
    stats.render(draw(120, 5100), 1, 16);
    stats.render(draw(110), 1, 16);
    stats.render(draw(90), 1, 16);
    stats.render(draw(80), 1, 16);

    const readouts = JSON.parse(`[${published.join(",")}]`);

    expect(readouts).toMatchObject([
      { calls: 100, busiest: { calls: 100, triangles: 1000 } },
      { calls: 110, busiest: { calls: 340, triangles: 5100 } },
      { calls: 80, busiest: { calls: 90, triangles: 900 } },
    ]);
    stats.close();
  });

  it("leaves the store to the newest mount", () => {
    const first = openSceneStats({
      info: fakeInfo(),
      gpu: "old",
      tier: "high",
      publish: () => {},
    });
    const second = openSceneStats({
      info: fakeInfo(),
      gpu: "new",
      tier: "high",
      publish: () => {},
    });

    first.close();
    expect(sceneStatsStore.getState().profile?.gpu).toBe("new");
    second.close();
    expect(sceneStatsStore.getState().enabled).toBe(false);
  });
});
