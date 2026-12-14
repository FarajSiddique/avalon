import { createDevStore } from "./dev-store";
import type { Tier } from "./quality-tier";

export interface SceneCounts {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
}

export interface DrawLoad {
  calls: number;
  triangles: number;
}

export interface SceneSnapshot extends SceneCounts {
  busiest: DrawLoad;
  frames: number;
  dpr: number;
  p50: number;
  p95: number;
  max: number;
}

export interface SceneProfile {
  gpu: string;
  tier: Tier;
  buildMs: number | null;
}

export interface LongTask {
  ms: number;
  at: number;
}

export interface SceneStatsState {
  enabled: boolean;
  profile: SceneProfile | null;
  snapshot: SceneSnapshot | null;
  longTask: LongTask | null;
}

export const sceneStatsStore = createDevStore<SceneStatsState>(
  "scene-stats",
  () => ({ enabled: false, profile: null, snapshot: null, longTask: null }),
);

export interface RenderInfo {
  autoReset: boolean;
  reset(): void;
  render: { calls: number; triangles: number };
  memory: { geometries: number; textures: number };
  programs: ArrayLike<unknown> | null;
}

export interface GpuContext {
  RENDERER: number;
  getExtension(name: string): object | null;
  getParameter(name: number): string | number | null;
}

const WINDOW = 240;
const PUBLISH_MS = 250;
const UNMASKED_RENDERER = 37_446;

export function statsRequested(search: string): boolean {
  return new URLSearchParams(search).get("stats") === "1";
}

export function percentile(values: ReadonlyArray<number>, p: number): number {
  if (values.length === 0) {
    return 0;
  }

  const sorted = values.toSorted((a, b) => a - b);
  const rank = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );

  return sorted[rank] ?? 0;
}

export function gpuName(gl: GpuContext): string {
  const name = gl.getExtension("WEBGL_debug_renderer_info")
    ? gl.getParameter(UNMASKED_RENDERER)
    : gl.getParameter(gl.RENDERER);

  return typeof name === "string" && name ? name : "unknown";
}

export function readCounts(info: RenderInfo): SceneCounts {
  return {
    calls: info.render.calls,
    triangles: info.render.triangles,
    geometries: info.memory.geometries,
    textures: info.memory.textures,
    programs: info.programs?.length ?? 0,
  };
}

const round1 = (ms: number) => Math.round(ms * 10) / 10;

export function createFrameSampler(capacity = WINDOW) {
  const times: Array<number> = [];
  let frames = 0;
  let max = 0;

  return (
    counts: SceneCounts,
    frameMs: number,
    dpr: number,
  ): Omit<SceneSnapshot, "busiest"> => {
    frames += 1;
    max = Math.max(max, frameMs);
    times.push(frameMs);

    if (times.length > capacity) {
      times.shift();
    }

    return {
      ...counts,
      frames,
      dpr,
      p50: round1(percentile(times, 50)),
      p95: round1(percentile(times, 95)),
      max: round1(max),
    };
  };
}

export interface SceneStatsOptions {
  info: RenderInfo;
  gpu: string;
  tier: SceneProfile["tier"];
  publish: (json: string) => void;
  now?: () => number;
}

let publisher: object | null = null;

export function openSceneStats({
  info,
  gpu,
  tier,
  publish,
  now = () => performance.now(),
}: SceneStatsOptions) {
  const sample = createFrameSampler();
  const opened = now();
  const owner = {};
  let published = Number.NEGATIVE_INFINITY;
  let busiest: DrawLoad = { calls: 0, triangles: 0 };

  publisher = owner;

  info.autoReset = false;
  sceneStatsStore.setState({
    enabled: true,
    profile: { gpu, tier, buildMs: null },
    snapshot: null,
  });

  const render = (draw: () => void, dpr: number, interval: number | null) => {
    const start = now();

    info.reset();
    draw();
    const end = now();
    const counts = readCounts(info);

    busiest = {
      calls: Math.max(busiest.calls, counts.calls),
      triangles: Math.max(busiest.triangles, counts.triangles),
    };

    const snapshot = {
      ...sample(counts, interval ?? end - start, dpr),
      busiest,
    };

    if (publisher !== owner) {
      return;
    }

    const { profile } = sceneStatsStore.getState();

    if (profile && profile.buildMs === null) {
      sceneStatsStore.setState({
        profile: { ...profile, buildMs: Math.round(end - opened) },
      });
    }

    if (interval !== null && end - published < PUBLISH_MS) {
      return;
    }

    published = end;
    busiest = { calls: 0, triangles: 0 };
    publish(JSON.stringify(snapshot));
    sceneStatsStore.setState({ snapshot });
  };

  const close = () => {
    info.autoReset = true;

    if (publisher !== owner) {
      return;
    }

    publisher = null;
    sceneStatsStore.setState({ enabled: false, profile: null, snapshot: null });
  };

  return { render, close };
}

export function longTasksSupported(): boolean {
  return (
    typeof PerformanceObserver !== "undefined" &&
    PerformanceObserver.supportedEntryTypes.includes("longtask")
  );
}

export function watchLongTasks(): () => void {
  if (!longTasksSupported()) {
    return () => {};
  }

  const observer = new PerformanceObserver((list) => {
    const last = list.getEntries().at(-1);

    if (last) {
      sceneStatsStore.setState({
        longTask: { ms: Math.round(last.duration), at: last.startTime },
      });
    }
  });

  observer.observe({ type: "longtask", buffered: true });

  return () => observer.disconnect();
}
