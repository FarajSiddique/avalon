import { describe, expect, it, vi } from "vitest";
import { SCENE_SETTINGS_KEY } from "@/client/storage-keys";
import {
  defaults,
  loadSettings,
  parseSettings,
  settingLimits,
  tableStyles,
} from "./scene-settings";

function storageWith(value: string | null) {
  return { getItem: vi.fn(() => value), setItem: vi.fn() };
}

describe("saved scene settings", () => {
  it("uses the defaults when nothing is saved", () => {
    expect(parseSettings(null)).toEqual(defaults);
    expect(defaults).toMatchObject({ table: "Starfall", polish: 0.25 });

    for (const [name] of settingLimits) {
      expect(defaults[name]).toBe(name === "polish" ? 0.25 : 1);
    }
  });

  it("keeps an older partial object and fills in the rest", () => {
    expect(parseSettings('{"table":"Briarwood","polish":0.65}')).toEqual({
      ...defaults,
      table: "Briarwood",
      polish: 0.65,
    });
    expect(parseSettings('{"brass":0.7}')).toEqual({ ...defaults, brass: 0.7 });
  });

  it("keeps a zero on every setting that allows one", () => {
    const zeroable = settingLimits.filter(([, min]) => min === 0);
    const saved = Object.fromEntries(zeroable.map(([name]) => [name, 0]));

    expect(zeroable.map(([name]) => name)).toEqual([
      "sway",
      "polish",
      "brass",
      "inlay",
      "fire",
      "moon",
      "fill",
      "mist",
      "fog",
      "bloom",
    ]);
    expect(parseSettings(JSON.stringify(saved))).toEqual({
      ...defaults,
      ...saved,
    });
  });

  it("accepts each limit and every table finish", () => {
    for (const [name, min, max] of settingLimits) {
      expect(parseSettings(JSON.stringify({ [name]: min }))[name]).toBe(min);
      expect(parseSettings(JSON.stringify({ [name]: max }))[name]).toBe(max);
    }

    for (const table of tableStyles) {
      expect(parseSettings(JSON.stringify({ table })).table).toBe(table);
    }

    expect(tableStyles).toEqual(["Starfall", "Moonwell", "Briarwood"]);
  });

  it("drops each bad field on its own and ignores unknown ones", () => {
    expect(
      parseSettings(
        JSON.stringify({
          table: "Unknown",
          hearth: 4,
          head: 1.8,
          tone: 0.2,
          moon: -1,
          fill: "1.7",
          fog: null,
          mist: true,
          bloom: 0,
          fire: 1.25,
          unknown: 1,
          toString: 2,
        }),
      ),
    ).toEqual({ ...defaults, bloom: 0, fire: 1.25 });
    expect(parseSettings('{"table":"starfall","sway":1e400}')).toEqual(
      defaults,
    );
  });

  it("falls back to the defaults for malformed JSON or a value that is not an object", () => {
    for (const text of [
      "{",
      "",
      "[]",
      "[1,2]",
      "3",
      '"moon"',
      "true",
      "null",
    ]) {
      expect(parseSettings(text), text).toEqual(defaults);
    }
  });

  it("reads the v1 key and never writes on load", () => {
    const storage = storageWith('{"moon":1.5,"fog":0}');

    expect(loadSettings(storage)).toEqual({ ...defaults, moon: 1.5, fog: 0 });
    expect(storage.getItem).toHaveBeenCalledWith(SCENE_SETTINGS_KEY);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it("keeps the scene usable when storage is missing or blocked", () => {
    expect(loadSettings(null)).toEqual(defaults);
    expect(loadSettings()).toEqual(defaults);
    expect(
      loadSettings({
        getItem: () => {
          throw new Error("blocked");
        },
      }),
    ).toEqual(defaults);
  });

  it("hands each scene its own copy", () => {
    const first = loadSettings(null);

    first.moon = 2;
    expect(loadSettings(null).moon).toBe(1);
    expect(Object.isFrozen(defaults)).toBe(true);
  });
});
