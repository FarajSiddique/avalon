import { QUEST_COUNT } from "@/shared/constants";
import type { TrackMoon, TrackPlay } from "../types";

export const TRACK_TOP = 1.145;
export const MOON_RING = 2.35;
export const MOON_SIZE = 0.28;
export const STONE_RING = 1.7;
export const STONE_SIZE = 0.13;
export const STONE_COUNT = 5;

const MOON_GAP = 0.14;
const STONE_GAP = 0.1;

export const MOON_STEP = 2 * Math.asin((MOON_SIZE + MOON_GAP / 2) / MOON_RING);
export const STONE_STEP =
  2 * Math.asin((STONE_SIZE + STONE_GAP / 2) / STONE_RING);

export interface Spot {
  x: number;
  z: number;
  angle: number;
}

export function farArc(
  youAz: number,
  index: number,
  count: number,
  step: number,
): number {
  const half = ((count - 1) * step) / 2;

  return youAz + Math.PI + half - index * step;
}

function spot(angle: number, radius: number): Spot {
  return { x: Math.sin(angle) * radius, z: Math.cos(angle) * radius, angle };
}

export function moonSpot(
  youAz: number,
  index: number,
  count = QUEST_COUNT,
): Spot {
  return spot(farArc(youAz, index, count, MOON_STEP), MOON_RING);
}

export function stoneSpot(youAz: number, index: number): Spot {
  return spot(farArc(youAz, index, STONE_COUNT, STONE_STEP), STONE_RING);
}

export function screenSide(youAz: number, at: Spot): number {
  return at.x * Math.cos(youAz) - at.z * Math.sin(youAz);
}

export type MoonTone = "dim" | "lit" | "success" | "fail" | "dark";

export type MoonSigil = "numeral" | "check" | "cross" | "none";

export interface MoonFace {
  tone: MoonTone;
  sigil: MoonSigil;
  numeral: number | null;
  crack: boolean;
  rims: 1 | 2;
  key: string;
}

function numeralFace(
  tone: "dim" | "lit",
  teamSize: number,
  rims: 1 | 2,
): MoonFace {
  return {
    tone,
    sigil: "numeral",
    numeral: teamSize,
    crack: false,
    rims,
    key: `${tone}.${teamSize}`,
  };
}

export function moonFace(moon: TrackMoon): MoonFace {
  const rims = moon.twoFails ? 2 : 1;

  switch (moon.state) {
    case "upcoming":
      return numeralFace("dim", moon.teamSize, rims);

    case "current":
      return numeralFace("lit", moon.teamSize, rims);

    case "success":
      return {
        tone: "success",
        sigil: "check",
        numeral: null,
        crack: false,
        rims,
        key: "success",
      };

    case "fail":
      return {
        tone: "fail",
        sigil: "cross",
        numeral: null,
        crack: true,
        rims,
        key: "fail",
      };

    case "unplayed":
      return {
        tone: "dark",
        sigil: "none",
        numeral: null,
        crack: false,
        rims,
        key: "dark",
      };
  }
}

export function moonKey(moon: TrackMoon): string {
  return `${moon.state}.${moon.teamSize}.${moon.twoFails ? 2 : 1}`;
}

export function trackSignature(track: TrackPlay | null): string {
  return track
    ? `${track.moons.map(moonKey).join(",")}|${track.rejections}`
    : "";
}

export type StoneLook = "empty" | "ember" | "warning";

export function stoneLooks(rejections: number): ReadonlyArray<StoneLook> {
  const filled = Math.max(0, Math.min(STONE_COUNT, Math.floor(rejections)));

  return Array.from({ length: STONE_COUNT }, (_, i): StoneLook => {
    if (i < filled) {
      return "ember";
    }

    return filled === STONE_COUNT - 1 && i === STONE_COUNT - 1
      ? "warning"
      : "empty";
  });
}

export function staggered(
  progress: number,
  index: number,
  count: number,
  spread: number,
): number {
  const share = count > 1 ? index / (count - 1) : 0;

  return Math.min(1, Math.max(0, (progress - share * spread) / (1 - spread)));
}
