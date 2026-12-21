import type { Avatar } from "@/shared/avatar";

export type LookPart = keyof Avatar;

export const PART_LABELS: Record<LookPart, string> = {
  skin: "Skin",
  headwear: "Headwear",
  cloak: "Cloak",
  emblem: "Emblem",
  body: "Body",
};

export const LOOK_PARTS: ReadonlyArray<LookPart> = [
  "skin",
  "headwear",
  "cloak",
  "emblem",
  "body",
];

export interface LookChange {
  part: LookPart;
  before: Avatar;
}

export function withChange<K extends LookPart>(
  look: Avatar,
  part: K,
  item: Avatar[K],
): Avatar {
  const next = { ...look };

  next[part] = item;

  return next;
}

export function nextPart(part: LookPart, key: string): LookPart | null {
  const at = LOOK_PARTS.indexOf(part);
  const last = LOOK_PARTS.length - 1;
  const index =
    key === "ArrowRight"
      ? (at + 1) % LOOK_PARTS.length
      : key === "ArrowLeft"
        ? (at + last) % LOOK_PARTS.length
        : key === "Home"
          ? 0
          : key === "End"
            ? last
            : -1;

  return LOOK_PARTS[index] ?? null;
}
