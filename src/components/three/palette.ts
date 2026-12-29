import { Color } from "three";

const ART_TOKENS = [
  "sky-top",
  "sky-mid",
  "sky-low",
  "sky-horizon",
  "star",
  "star-blue",
  "star-pink",
  "star-amber",
  "moon",
  "cloud",
  "cloud-light",
  "cloud-deep",
  "cloud-bright",
  "cloud-edge",
  "cloud-edge-dim",
  "hill-0",
  "hill-1",
  "hill-2",
  "hill-3",
  "hill-4",
  "ground",
  "ground-dark",
  "ground-lit-1",
  "ground-lit-2",
  "ground-lit-3",
  "river",
  "outline",
  "tree",
  "tree-light",
  "trunk",
  "tent",
  "tent-shade",
  "tent-stripe",
  "tent-dark",
  "log",
  "log-end",
  "stone",
  "stone-shade",
  "cloak-white",
  "steel",
  "gold",
  "banner",
  "fire-outer",
  "fire-mid",
  "fire-core",
  "fire-glow",
  "window",
  "skin-porcelain",
  "skin-peach",
  "skin-honey",
  "skin-bronze",
  "skin-umber",
  "skin-ebony",
  "skin-moss",
  "skin-frost",
  "skin-lilac",
  "skin-ghost",
  "skin-gilded",
  "skin-starborn",
  "mark",
  "lady",
  "good",
  "evil",
  "charm",
  "success",
  "fail",
  "eclipse",
] as const;

export type ArtToken = (typeof ART_TOKENS)[number];
export type Palette = Record<ArtToken, Color>;

export function isArtToken(name: string): name is ArtToken {
  return ART_TOKENS.some((token) => token === name);
}

function isComplete(colors: Partial<Palette>): colors is Palette {
  return ART_TOKENS.every((token) => colors[token] !== undefined);
}

export function readPalette(el: Element): Palette {
  const style = getComputedStyle(el);
  const out: Partial<Palette> = {};

  for (const token of ART_TOKENS) {
    const value = style.getPropertyValue(`--art-${token}`).trim();
    const color = new Color();

    try {
      if (value) {
        color.setStyle(value);
      }
    } catch {}

    out[token] = color;
  }

  if (!isComplete(out)) {
    throw new Error("The art palette is incomplete");
  }

  return out;
}

export function paletteFrom(colorOf: (token: ArtToken) => Color): Palette {
  const out: Partial<Palette> = {};

  for (const token of ART_TOKENS) {
    out[token] = colorOf(token);
  }

  if (!isComplete(out)) {
    throw new Error("The art palette is incomplete");
  }

  return out;
}
