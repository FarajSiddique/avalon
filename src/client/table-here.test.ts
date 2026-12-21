import { afterEach, describe, expect, it, vi } from "vitest";
import {
  roleViews,
  tableViews,
  lobbyAfter,
} from "@/components/table/table-fixtures";
import { TABLE_HERE_KEY } from "./storage-keys";
import { createTableHereStore, isController } from "./table-here";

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

describe("which phone is a controller", () => {
  const vote = tableViews.vote;

  it("is a game view with a big screen attached and the table not asked for here", () => {
    expect(isController({ ...vote, bigScreen: true }, false)).toBe(true);
  });

  it("is the table when no big screen is attached", () => {
    expect(isController({ ...vote, bigScreen: false }, false)).toBe(false);
  });

  it("is the table when this phone shows the table here", () => {
    expect(isController({ ...vote, bigScreen: true }, true)).toBe(false);
  });

  it("is a controller in every game phase, role reveal included", () => {
    expect(isController({ ...roleViews.merlin, bigScreen: true }, false)).toBe(
      true,
    );
  });

  it("is never the lobby", () => {
    expect(isController({ ...lobbyAfter(true), bigScreen: true }, false)).toBe(
      false,
    );
  });
});

describe("the table-here switch", () => {
  it("is off on a phone that never turned it on", () => {
    vi.stubGlobal("window", { localStorage: fakeStorage() });

    expect(createTableHereStore().read()).toBe(false);
  });

  it("is saved for this device and read back by the next page", () => {
    const localStorage = fakeStorage();

    vi.stubGlobal("window", { localStorage });
    const first = createTableHereStore();
    const heard = vi.fn();

    first.subscribe(heard);
    first.set(true);

    expect(first.read()).toBe(true);
    expect(heard).toHaveBeenCalled();
    expect(localStorage.getItem(TABLE_HERE_KEY)).toBe("on");
    expect(createTableHereStore().read()).toBe(true);

    first.set(false);

    expect(localStorage.getItem(TABLE_HERE_KEY)).toBeNull();
    expect(createTableHereStore().read()).toBe(false);
  });

  it("still switches for this page when storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };

    vi.stubGlobal("window", { localStorage: blocked });
    const store = createTableHereStore();

    expect(store.read()).toBe(false);
    store.set(true);
    expect(store.read()).toBe(true);
  });
});
