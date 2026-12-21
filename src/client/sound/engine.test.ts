import { afterEach, describe, expect, it, vi } from "vitest";
import { SOUND_STORAGE_KEY } from "@/client/storage-keys";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function quietEngine() {
  const dispatchEvent = vi.fn();
  const vibrate = vi.fn();

  vi.stubGlobal("window", {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent,
    setTimeout,
    localStorage: {
      getItem: (key: string) => (key === SOUND_STORAGE_KEY ? "on" : null),
      setItem: vi.fn(),
    },
  });
  vi.stubGlobal("navigator", {
    vibrate,
    userActivation: { hasBeenActive: false },
  });
  vi.stubGlobal("document", {
    hidden: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  vi.stubGlobal(
    "CustomEvent",
    class {
      constructor(
        readonly type: string,
        readonly init: unknown,
      ) {}
    },
  );
  const engine = await import("./engine");

  return { engine, dispatchEvent, vibrate };
}

describe("a quiet page", () => {
  it("plays and announces no cue while held, but keeps the buzz", async () => {
    const { engine, dispatchEvent, vibrate } = await quietEngine();
    const release = engine.holdQuiet();

    engine.play("suspense");
    engine.play("vote-lock");

    expect(dispatchEvent).not.toHaveBeenCalled();
    expect(vibrate).toHaveBeenCalledTimes(1);

    release();
    engine.play("suspense");

    expect(dispatchEvent).toHaveBeenCalledTimes(1);
  });

  it("buzzes only when the sound switch is on, as before", async () => {
    const { engine, vibrate } = await quietEngine();
    const release = engine.holdQuiet();

    engine.setEnabled(false);
    engine.play("card-play");

    expect(vibrate).not.toHaveBeenCalled();
    release();
  });
});
