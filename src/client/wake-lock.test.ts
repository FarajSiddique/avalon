import { afterEach, describe, expect, it, vi } from "vitest";
import { holdWakeLock } from "./wake-lock";

interface FakeSentinel {
  released: boolean;
  release: () => Promise<void>;
}

function fakeBrowser(visibility: "visible" | "hidden" = "visible") {
  const sentinels: Array<FakeSentinel> = [];
  const listeners = new Set<() => void>();
  const doc = {
    visibilityState: visibility,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  const request = vi.fn(async () => {
    const sentinel: FakeSentinel = {
      released: false,
      release: async () => {
        sentinel.released = true;
      },
    };

    sentinels.push(sentinel);

    return sentinel;
  });

  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", { wakeLock: { request } });

  return {
    request,
    sentinels,
    listeners,
    show() {
      doc.visibilityState = "visible";
      listeners.forEach((fn) => fn());
    },
    hide() {
      doc.visibilityState = "hidden";
      sentinels.forEach((s) => (s.released = true));
      listeners.forEach((fn) => fn());
    },
  };
}

const settle = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

describe("holdWakeLock", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks for a screen wake lock when the game starts @6-check-11", async () => {
    const browser = fakeBrowser();

    holdWakeLock();
    await settle();

    expect(browser.request).toHaveBeenCalledExactlyOnceWith("screen");
  });

  it("asks again when the page becomes visible @6-check-11", async () => {
    const browser = fakeBrowser();

    holdWakeLock();
    await settle();
    browser.hide();
    await settle();

    expect(browser.request).toHaveBeenCalledTimes(1);

    browser.show();
    await settle();

    expect(browser.request).toHaveBeenCalledTimes(2);
    expect(browser.sentinels[1]?.released).toBe(false);
  });

  it("asks again after the browser released a lock granted as the page hid @6-check-11", async () => {
    const browser = fakeBrowser();

    holdWakeLock();
    browser.hide();
    await settle();
    browser.sentinels.forEach((s) => (s.released = true));
    browser.show();
    await settle();

    expect(browser.request).toHaveBeenCalledTimes(2);
  });

  it("does not ask while the page is hidden @6-check-11", async () => {
    const browser = fakeBrowser("hidden");

    holdWakeLock();
    await settle();

    expect(browser.request).not.toHaveBeenCalled();
  });

  it("releases the lock and stops listening at game over @6-check-11", async () => {
    const browser = fakeBrowser();
    const release = holdWakeLock();

    await settle();
    release();
    await settle();

    expect(browser.sentinels[0]?.released).toBe(true);
    expect(browser.listeners.size).toBe(0);

    browser.show();
    await settle();

    expect(browser.request).toHaveBeenCalledTimes(1);
  });

  it("releases a lock that arrives after the clean-up @6-check-11", async () => {
    const browser = fakeBrowser();
    const release = holdWakeLock();

    release();
    await settle();

    expect(browser.sentinels[0]?.released).toBe(true);
  });

  it("swallows a refused request @6-check-11", async () => {
    const browser = fakeBrowser();

    browser.request.mockRejectedValueOnce(new Error("NotAllowedError"));

    const release = holdWakeLock();

    await settle();

    expect(() => release()).not.toThrow();
  });

  it("does nothing in a browser without the API @6-check-11", () => {
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("document", {
      visibilityState: "visible",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });

    expect(() => holdWakeLock()()).not.toThrow();
  });
});
