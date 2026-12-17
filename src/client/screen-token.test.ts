import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearScreenToken,
  loadScreenToken,
  saveScreenToken,
  screenKey,
} from "./screen-token";
import { SCREEN_KEY_PREFIX } from "./storage-keys";

function fakeStorage(): Storage {
  const items = new Map<string, string>();

  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => {
      items.delete(key);
    },
    setItem: (key, value) => {
      items.set(key, value);
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the screen token", () => {
  it("is kept under the room's code", () => {
    expect(screenKey("KNGT")).toBe(`${SCREEN_KEY_PREFIX}KNGT`);
  });

  it("is saved, read back and cleared for one room only", () => {
    const localStorage = fakeStorage();

    vi.stubGlobal("window", { localStorage });
    saveScreenToken("KNGT", "KNGT.secret");
    saveScreenToken("WXYZ", "WXYZ.other");
    expect(loadScreenToken("KNGT")).toBe("KNGT.secret");
    clearScreenToken("KNGT");
    expect(loadScreenToken("KNGT")).toBeNull();
    expect(loadScreenToken("WXYZ")).toBe("WXYZ.other");
  });

  it("reads as missing and ignores writes when storage is blocked", () => {
    const blocked = new Proxy(
      {},
      {
        get: () => {
          throw new Error("blocked");
        },
      },
    );

    vi.stubGlobal("window", { localStorage: blocked });
    expect(loadScreenToken("KNGT")).toBeNull();
    expect(() => saveScreenToken("KNGT", "KNGT.secret")).not.toThrow();
    expect(() => clearScreenToken("KNGT")).not.toThrow();
  });
});
