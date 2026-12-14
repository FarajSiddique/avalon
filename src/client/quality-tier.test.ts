import { describe, expect, it } from "vitest";
import {
  chooseTier,
  createTierProbe,
  pinnedTier,
  readVerdict,
  saveVerdict,
  viewportTier,
  type TierStorage,
  type TierVerdict,
} from "./quality-tier";
import { TIER_STORAGE_KEY } from "./storage-keys";

function memoryStorage(): TierStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();

  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
  };
}

function probeWith() {
  const verdicts: Array<TierVerdict> = [];
  const probe = createTierProbe({ onVerdict: (v) => verdicts.push(v) });

  const run = (ms: number, frames: number, ending = false) => {
    const steps: Array<string | null> = [];

    for (let i = 0; i < frames; i++) {
      steps.push(probe.frame(ms, ending));
    }

    return steps.filter((step) => step !== null);
  };

  return { probe, verdicts, run };
}

describe("the starting tier", () => {
  it("is high on a wide screen and standard on a phone", () => {
    expect(viewportTier(1440, 900)).toBe("high");
    expect(viewportTier(390, 844)).toBe("standard");
    expect(viewportTier(844, 390)).toBe("standard");
  });

  it("is pinned by ?tier= only with ?stats=1", () => {
    expect(pinnedTier("?stats=1&tier=low")).toBe("low");
    expect(pinnedTier("?tier=low")).toBeNull();
    expect(pinnedTier("?stats=1&tier=ultra")).toBeNull();
  });

  it("is low without a probe once a device was found slow", () => {
    expect(
      chooseTier({
        search: "",
        width: 1440,
        height: 900,
        verdict: "low",
        automated: false,
      }),
    ).toEqual({ tier: "low", probe: false });
  });

  it("probes only a device that was never probed and is not automated", () => {
    const base = { search: "", width: 390, height: 844, automated: false };

    expect(chooseTier({ ...base, verdict: null })).toEqual({
      tier: "standard",
      probe: true,
    });
    expect(chooseTier({ ...base, verdict: "kept" })).toEqual({
      tier: "standard",
      probe: false,
    });
    expect(chooseTier({ ...base, verdict: null, automated: true })).toEqual({
      tier: "standard",
      probe: false,
    });
  });

  it("lets a pin win over a remembered verdict", () => {
    expect(
      chooseTier({
        search: "?stats=1&tier=high",
        width: 390,
        height: 844,
        verdict: "low",
        automated: true,
      }),
    ).toEqual({ tier: "high", probe: false });
  });
});

describe("the remembered verdict", () => {
  it("round-trips through storage under the tier key", () => {
    const storage = memoryStorage();

    expect(readVerdict(storage)).toBeNull();
    saveVerdict(storage, "low");
    expect(storage.items.get(TIER_STORAGE_KEY)).toBe("low");
    expect(readVerdict(storage)).toBe("low");
  });

  it("ignores an unknown value and a storage that throws", () => {
    const storage = memoryStorage();

    storage.items.set(TIER_STORAGE_KEY, "fast");
    expect(readVerdict(storage)).toBeNull();

    const broken: TierStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };

    expect(readVerdict(broken)).toBeNull();
    expect(() => saveVerdict(broken, "low")).not.toThrow();
    expect(readVerdict(null)).toBeNull();
  });
});

describe("the frame probe", () => {
  it("keeps the tier when the 75th percentile frame is 22 ms or less", () => {
    const { run, verdicts, probe } = probeWith();

    expect(run(16, 200)).toEqual([]);
    expect(verdicts).toEqual(["kept"]);
    expect(probe.verdict()).toBe("kept");
  });

  it("steps down to low after 3 s when the 75th percentile frame is over 22 ms", () => {
    const { run, verdicts } = probeWith();

    expect(run(30, 3 + 99)).toEqual([]);
    expect(verdicts).toEqual([]);
    expect(run(30, 1)).toEqual(["low"]);
    expect(verdicts).toEqual(["low"]);
    expect(run(30, 50)).toEqual([]);
  });

  it("reads the 75th percentile, not the worst frame", () => {
    const { probe, verdicts } = probeWith();

    for (let i = 0; i < 400; i++) {
      probe.frame(i % 5 === 0 ? 60 : 12, false);
    }

    expect(verdicts).toEqual(["kept"]);
  });

  it("skips the first frames, which compile shaders", () => {
    const { probe, verdicts } = probeWith();

    for (let i = 0; i < 3; i++) {
      probe.frame(900, false);
    }

    for (let i = 0; i < 200; i++) {
      probe.frame(16, false);
    }

    expect(verdicts).toEqual(["kept"]);
  });

  it("never changes the tier mid-ending, and steps down once it ends", () => {
    const { run, verdicts } = probeWith();

    expect(run(40, 200, true)).toEqual([]);
    expect(verdicts).toEqual(["low"]);
    expect(run(40, 1, false)).toEqual(["low"]);
    expect(run(40, 10, false)).toEqual([]);
  });
});
