import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  LAST_HEARD_VOLUME_STORAGE_KEY,
  SAVED_LOOK_KEY,
  SCENE_SETTINGS_KEY,
  SCREEN_KEY_PREFIX,
  SEAT_KEY_PREFIX,
  SOUND_STORAGE_KEY,
  TABLE_HERE_KEY,
  TIER_STORAGE_KEY,
  VOLUME_STORAGE_KEY,
} from "./storage-keys";

const root = path.resolve(import.meta.dirname, "../..");

const skip = new Set([
  "node_modules",
  "dist",
  ".git",
  ".wrangler",
  ".tanstack",
  "playwright-report",
  "test-results",
]);

function sourceFiles(dir: string, found: Array<string> = []): Array<string> {
  for (const name of readdirSync(dir)) {
    if (skip.has(name)) {
      continue;
    }

    const full = path.join(dir, name);

    if (statSync(full).isDirectory()) {
      sourceFiles(full, found);
    } else if (/\.(ts|tsx|mjs)$/.test(name)) {
      found.push(full);
    }
  }

  return found;
}

function copiesOf(needle: string, owner: string): Array<string> {
  const ownerPath = path.join(root, owner);

  return sourceFiles(root)
    .filter(
      (file) =>
        file !== ownerPath && readFileSync(file, "utf8").includes(needle),
    )
    .map((file) => path.relative(root, file));
}

describe("a storage key is written in one module", () => {
  it("seat tokens go through seatKey", () => {
    expect(
      copiesOf(SEAT_KEY_PREFIX, "src/client/storage-keys.ts"),
      `Use seatKey from @/client/session. The prefix ${SEAT_KEY_PREFIX} is written only in src/client/storage-keys.ts.`,
    ).toEqual([]);
  });

  it("screen tokens go through screenKey", () => {
    expect(
      copiesOf(SCREEN_KEY_PREFIX, "src/client/storage-keys.ts"),
      `Use screenKey from @/client/screen-token. The prefix ${SCREEN_KEY_PREFIX} is written only in src/client/storage-keys.ts.`,
    ).toEqual([]);
  });

  it("a saved look goes through SAVED_LOOK_KEY", () => {
    expect(
      copiesOf(SAVED_LOOK_KEY, "src/client/storage-keys.ts"),
      `Import SAVED_LOOK_KEY from @/client/storage-keys instead of writing ${SAVED_LOOK_KEY} by hand.`,
    ).toEqual([]);
  });

  it("the sound switch goes through SOUND_STORAGE_KEY", () => {
    expect(
      copiesOf(SOUND_STORAGE_KEY, "src/client/storage-keys.ts"),
      `Import SOUND_STORAGE_KEY from @/client/storage-keys instead of writing ${SOUND_STORAGE_KEY} by hand.`,
    ).toEqual([]);
  });

  it("the volume goes through VOLUME_STORAGE_KEY", () => {
    expect(
      copiesOf(VOLUME_STORAGE_KEY, "src/client/storage-keys.ts"),
      `Import VOLUME_STORAGE_KEY from @/client/storage-keys instead of writing ${VOLUME_STORAGE_KEY} by hand.`,
    ).toEqual([]);
  });

  it("the last audible volume goes through LAST_HEARD_VOLUME_STORAGE_KEY", () => {
    expect(
      copiesOf(LAST_HEARD_VOLUME_STORAGE_KEY, "src/client/storage-keys.ts"),
      `Import LAST_HEARD_VOLUME_STORAGE_KEY from @/client/storage-keys instead of writing ${LAST_HEARD_VOLUME_STORAGE_KEY} by hand.`,
    ).toEqual([]);
  });

  it("the remembered quality tier goes through TIER_STORAGE_KEY", () => {
    expect(
      copiesOf(TIER_STORAGE_KEY, "src/client/storage-keys.ts"),
      `Import TIER_STORAGE_KEY from @/client/storage-keys instead of writing ${TIER_STORAGE_KEY} by hand.`,
    ).toEqual([]);
  });

  it("the saved scene settings go through SCENE_SETTINGS_KEY", () => {
    expect(
      copiesOf(SCENE_SETTINGS_KEY, "src/client/storage-keys.ts"),
      `Import SCENE_SETTINGS_KEY from @/client/storage-keys instead of writing ${SCENE_SETTINGS_KEY} by hand.`,
    ).toEqual([]);
  });

  it("the table-here switch goes through TABLE_HERE_KEY", () => {
    expect(
      copiesOf(TABLE_HERE_KEY, "src/client/storage-keys.ts"),
      `Import TABLE_HERE_KEY from @/client/storage-keys instead of writing ${TABLE_HERE_KEY} by hand.`,
    ).toEqual([]);
  });
});
