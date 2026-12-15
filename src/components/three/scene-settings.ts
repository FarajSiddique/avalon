import { SCENE_SETTINGS_KEY } from "@/client/storage-keys";

export const tableStyles = ["Starfall", "Moonwell", "Briarwood"] as const;

export type TableStyle = (typeof tableStyles)[number];

export const settingLimits = [
  ["head", 0.85, 1.05],
  ["sway", 0, 2],
  ["tone", 0.35, 1.65],
  ["polish", 0, 1],
  ["brass", 0, 2],
  ["inlay", 0, 2],
  ["hearth", 0.55, 1.1],
  ["fire", 0, 2],
  ["moon", 0, 2],
  ["fill", 0, 2],
  ["mist", 0, 2],
  ["fog", 0, 2],
  ["bloom", 0, 2],
] as const;

export type SettingName = (typeof settingLimits)[number][0];

export type SceneSettings = Record<SettingName, number> & { table: TableStyle };

export const defaults: Readonly<SceneSettings> = Object.freeze({
  table: "Starfall",
  head: 1,
  sway: 1,
  tone: 1,
  polish: 0.25,
  brass: 1,
  inlay: 1,
  hearth: 1,
  fire: 1,
  moon: 1,
  fill: 1,
  mist: 1,
  fog: 1,
  bloom: 1,
});

export interface SettingsStorage {
  getItem(key: string): string | null;
}

export function parseSettings(text: string | null): SceneSettings {
  const result: SceneSettings = { ...defaults };
  let stored: unknown;

  try {
    stored = JSON.parse(text ?? "null");
  } catch {
    return result;
  }

  if (typeof stored !== "object" || stored === null || Array.isArray(stored)) {
    return result;
  }

  const fields: ReadonlyMap<string, unknown> = new Map(Object.entries(stored));
  const table = fields.get("table");

  result.table = tableStyles.find((style) => style === table) ?? result.table;

  for (const [name, min, max] of settingLimits) {
    const value = fields.get(name);

    if (typeof value === "number" && value >= min && value <= max) {
      result[name] = value;
    }
  }

  return result;
}

export function loadSettings(
  storage: SettingsStorage | null = browserStorage(),
): SceneSettings {
  try {
    return parseSettings(storage?.getItem(SCENE_SETTINGS_KEY) ?? null);
  } catch {
    return { ...defaults };
  }
}

function browserStorage(): SettingsStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
