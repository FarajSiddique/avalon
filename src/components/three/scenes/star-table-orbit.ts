import type { FlightPath, Pointer } from "../types";
import { CAMERA_CLEARANCE } from "./vale";

export interface Orbit {
  az: number;
  dist: number;
  height: number;
}

export const LOWEST_CAMERA = 2.4;
export const PINE_CLEARANCE = 1.5;

const UNDER_THE_PINES = CAMERA_CLEARANCE - PINE_CLEARANCE;
const CANOPY_RISE = 5.5;
const OVER_THE_CANOPY = 21;

export function makeOrbit(): Orbit {
  return { az: 0, dist: 0, height: 0 };
}

export function heroOrbit(
  time: number,
  pointer: Pointer,
  aspect: number,
  out: Orbit = makeOrbit(),
): Orbit {
  out.az = -0.4 + time * 0.03 + pointer.x * 0.45;
  out.dist = aspect < 1 ? 24 : 20;
  out.height = 6.5 + pointer.y * 1.8 + Math.sin(time * 0.08) * 0.5;

  return out;
}

export function flightOrbit(
  hero: Readonly<Orbit>,
  framed: Readonly<Orbit>,
  blend: number,
  path: FlightPath | undefined,
  out: Orbit = makeOrbit(),
): Orbit {
  const bow = Math.sin(Math.PI * blend);
  const lift = path === "create" ? 15 : path === "join" ? -3.5 : 2;
  const reach =
    path === "create"
      ? -7
      : Math.min(
          3,
          Math.max(0, UNDER_THE_PINES - Math.max(hero.dist, framed.dist)),
        );
  const swing = path === "join" ? 1.1 : 0;

  out.az = mix(hero.az, framed.az, blend) + swing * bow;
  out.dist = mix(hero.dist, framed.dist, blend) + reach * bow;
  out.height = Math.max(
    LOWEST_CAMERA,
    mix(hero.height, framed.height, blend) + lift * bow,
    Math.min(OVER_THE_CANOPY, (out.dist - UNDER_THE_PINES) * CANOPY_RISE),
  );

  return out;
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
