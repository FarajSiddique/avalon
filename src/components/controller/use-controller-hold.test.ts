import { afterEach, describe, expect, it, vi } from "vitest";
import { heldUntil } from "./use-controller-hold";

function earlyTimers(now: { at: number }) {
  const due: Array<{ at: number; run: () => void }> = [];

  vi.stubGlobal("performance", { now: () => now.at });
  vi.stubGlobal("document", {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  vi.stubGlobal("window", {
    setTimeout: (run: () => void, wait: number) => {
      due.push({ at: now.at + wait - 0.5, run });

      return due.length;
    },
    clearTimeout: vi.fn(),
  });

  return () => {
    const next = due.shift();

    if (next) {
      now.at = next.at;
      next.run();
    }
  };
}

describe("heldUntil", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("still ends the hold when the browser wakes its timer a little early", () => {
    const now = { at: 1000 };
    const fire = earlyTimers(now);
    const change = vi.fn();

    heldUntil(7000)(change);
    fire();
    expect(change).not.toHaveBeenCalled();
    fire();
    expect(now.at).toBeGreaterThanOrEqual(7000);
    expect(change).toHaveBeenCalledTimes(1);
  });
});
