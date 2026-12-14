import { percentile, statsRequested } from "./scene-stats";
import { TIER_STORAGE_KEY } from "./storage-keys";

export const TIERS = ["high", "standard", "low"] as const;

export type Tier = (typeof TIERS)[number];

export type TierVerdict = "kept" | "low";

export const PROBE_MS = 3000;
export const SLOW_FRAME_MS = 22;
export const PROBE_WARMUP_FRAMES = 3;

export interface TierStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function isTier(value: string | null): value is Tier {
  return TIERS.some((tier) => tier === value);
}

export function viewportTier(width: number, height: number): Tier {
  return Math.min(width, height) < 600 ? "standard" : "high";
}

export function pinnedTier(search: string): Tier | null {
  if (!statsRequested(search)) {
    return null;
  }

  const value = new URLSearchParams(search).get("tier");

  return isTier(value) ? value : null;
}

export function readVerdict(storage: TierStorage | null): TierVerdict | null {
  try {
    const value = storage?.getItem(TIER_STORAGE_KEY) ?? null;

    return value === "kept" || value === "low" ? value : null;
  } catch {
    return null;
  }
}

export function saveVerdict(
  storage: TierStorage | null,
  verdict: TierVerdict,
): void {
  try {
    storage?.setItem(TIER_STORAGE_KEY, verdict);
  } catch {}
}

export interface TierChoice {
  tier: Tier;
  probe: boolean;
}

export function chooseTier({
  search,
  width,
  height,
  verdict,
  automated,
}: {
  search: string;
  width: number;
  height: number;
  verdict: TierVerdict | null;
  automated: boolean;
}): TierChoice {
  const pinned = pinnedTier(search);

  if (pinned) {
    return { tier: pinned, probe: false };
  }

  if (verdict === "low") {
    return { tier: "low", probe: false };
  }

  return {
    tier: viewportTier(width, height),
    probe: verdict === null && !automated,
  };
}

export interface TierProbe {
  frame(intervalMs: number, ending: boolean): Tier | null;
  verdict(): TierVerdict | null;
}

export function createTierProbe({
  onVerdict,
  durationMs = PROBE_MS,
  limitMs = SLOW_FRAME_MS,
  warmup = PROBE_WARMUP_FRAMES,
}: {
  onVerdict: (verdict: TierVerdict) => void;
  durationMs?: number;
  limitMs?: number;
  warmup?: number;
}): TierProbe {
  const times: Array<number> = [];
  let skipped = 0;
  let spent = 0;
  let decided: TierVerdict | null = null;
  let applied = false;

  const frame = (intervalMs: number, ending: boolean): Tier | null => {
    if (applied) {
      return null;
    }

    if (!decided) {
      if (skipped < warmup) {
        skipped += 1;

        return null;
      }

      times.push(intervalMs);
      spent += intervalMs;

      if (spent < durationMs) {
        return null;
      }

      decided = percentile(times, 75) > limitMs ? "low" : "kept";
      onVerdict(decided);
    }

    if (decided === "kept") {
      applied = true;

      return null;
    }

    if (ending) {
      return null;
    }

    applied = true;

    return "low";
  };

  return { frame, verdict: () => decided };
}
