const STARTER_CLOAKS = [
  "rose",
  "indigo",
  "river",
  "moss",
  "plum",
  "amber",
  "canvas",
  "slate",
] as const;

export const CLOAKS = [...STARTER_CLOAKS, "white"] as const;
const STARTER_HEADWEAR = ["bare", "hood", "helm", "circlet", "cap"] as const;

export const HEADWEAR = [...STARTER_HEADWEAR, "wizard"] as const;
export const BODIES = ["male", "female"] as const;
export const NATURAL_SKINS = [
  "porcelain",
  "peach",
  "honey",
  "bronze",
  "umber",
  "ebony",
] as const;
export const FANTASY_SKINS = [
  "moss",
  "frost",
  "lilac",
  "ghost",
  "gilded",
  "starborn",
] as const;
export const SKINS = [...NATURAL_SKINS, ...FANTASY_SKINS] as const;
export const EMBLEMS = ["star", "moon", "sun", "leaf", "key"] as const;

export type Cloak = (typeof CLOAKS)[number];
export type Headwear = (typeof HEADWEAR)[number];
export type Emblem = (typeof EMBLEMS)[number];
export type Body = (typeof BODIES)[number];
export type Skin = (typeof SKINS)[number];

export interface Avatar {
  body: Body;
  skin: Skin;
  cloak: Cloak;
  headwear: Headwear;
  emblem: Emblem;
}

export const DEFAULT_AVATAR: Avatar = {
  body: "female",
  skin: "honey",
  cloak: "indigo",
  headwear: "hood",
  emblem: "star",
};

function pick<T extends string>(
  list: ReadonlyArray<T>,
  value: unknown,
  fallback: T,
): T {
  return list.find((item) => item === value) ?? fallback;
}

export function sanitizeAvatar(input: unknown): Avatar {
  const v = typeof input === "object" && input !== null ? input : {};

  return {
    body: pick(BODIES, "body" in v ? v.body : null, DEFAULT_AVATAR.body),
    skin: pick(SKINS, "skin" in v ? v.skin : null, DEFAULT_AVATAR.skin),
    cloak: pick(CLOAKS, "cloak" in v ? v.cloak : null, DEFAULT_AVATAR.cloak),
    headwear: pick(
      HEADWEAR,
      "headwear" in v ? v.headwear : null,
      DEFAULT_AVATAR.headwear,
    ),
    emblem: pick(
      EMBLEMS,
      "emblem" in v ? v.emblem : null,
      DEFAULT_AVATAR.emblem,
    ),
  };
}

function itemAt<T>(list: ReadonlyArray<T>, index: number): T {
  const item = list[index];

  if (item === undefined) {
    throw new Error(`No item at ${index} of a ${list.length}-item list.`);
  }

  return item;
}

export function avatarFor(id: string): Avatar {
  let h = 2_166_136_261;

  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16_777_619);
  }

  const h2 = Math.imul(h ^ (h >>> 15), 0x2c_1b_3c_6d);
  const at = <T>(list: ReadonlyArray<T>, shift: number, from = h): T =>
    itemAt(list, ((from >>> shift) & 0xff) % list.length);

  return {
    body: at(BODIES, 0, h2),
    skin: at(SKINS, 8, h2),
    cloak: at(STARTER_CLOAKS, 0),
    headwear: at(STARTER_HEADWEAR, 8),
    emblem: at(EMBLEMS, 16),
  };
}

export function avatarKey(a: Avatar): string {
  return `${a.body}/${a.skin}/${a.cloak}/${a.headwear}/${a.emblem}`;
}
