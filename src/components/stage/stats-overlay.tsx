import { useStore } from "zustand";
import {
  longTasksSupported,
  sceneStatsStore,
  watchLongTasks,
  type LongTask,
} from "@/client/scene-stats";

function thousands(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

function longTaskText(task: LongTask | null): string {
  if (!longTasksSupported()) {
    return "n/a";
  }

  return task ? `${task.ms} ms at ${(task.at / 1000).toFixed(1)} s` : "none";
}

function watch(el: HTMLDivElement | null) {
  return el ? watchLongTasks() : undefined;
}

export function StatsOverlay() {
  const enabled = useStore(sceneStatsStore, (s) => s.enabled);
  const profile = useStore(sceneStatsStore, (s) => s.profile);
  const snapshot = useStore(sceneStatsStore, (s) => s.snapshot);
  const longTask = useStore(sceneStatsStore, (s) => s.longTask);

  if (!enabled || !profile) {
    return null;
  }

  const rows: Array<[string, string]> = [
    ["GPU", profile.gpu],
    ["Tier", `${profile.tier} · ${snapshot ? snapshot.dpr : "?"}x`],
    [
      "Draws",
      snapshot
        ? `${snapshot.calls} · ${thousands(snapshot.triangles)} tris`
        : "…",
    ],
    ["Frame", snapshot ? `p50 ${snapshot.p50} · p95 ${snapshot.p95} ms` : "…"],
    ["Longest", snapshot ? `${snapshot.max} ms` : "…"],
    [
      "GPU mem",
      snapshot
        ? `${snapshot.geometries} geo · ${snapshot.textures} tex · ${snapshot.programs} prog`
        : "…",
    ],
    ["Long task", longTaskText(longTask)],
    ["Build", profile.buildMs === null ? "…" : `${profile.buildMs} ms`],
  ];

  return (
    <div ref={watch} data-stats-overlay="" className="sl-stats" aria-hidden>
      {rows.map(([label, value]) => (
        <span
          key={label}
          className={
            label === "GPU"
              ? "sl-stats__item sl-stats__item--gpu"
              : "sl-stats__item"
          }
        >
          <span className="sl-stats__label">{label}</span>
          {value}
        </span>
      ))}
    </div>
  );
}
