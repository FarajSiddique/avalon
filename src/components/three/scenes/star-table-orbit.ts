import type { FlightPath, Layout, Pointer } from "../types";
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

export interface Lift {
  reach: number;
  rise: number;
}

export function makeLift(): Lift {
  return { reach: 0, rise: 0 };
}

export function liftFor(
  hero: Readonly<Orbit>,
  framed: Readonly<Orbit>,
  path: FlightPath | undefined,
  out: Lift = makeLift(),
): Lift {
  const lift = path === "create" ? 15 : path === "join" ? -3.5 : 2;

  out.reach =
    path === "create"
      ? -7
      : Math.min(
          3,
          Math.max(0, UNDER_THE_PINES - Math.max(hero.dist, framed.dist)),
        );
  out.rise = lift + clearingLift(hero, framed, out.reach, lift);

  return out;
}

export class LiftLatch {
  readonly lift = makeLift();
  private fresh = false;
  private path: FlightPath | undefined;
  private width = 0;
  private height = 0;

  latch(
    hero: Readonly<Orbit>,
    framed: Readonly<Orbit>,
    blend: number,
    path: FlightPath | undefined,
    layout: Readonly<Layout>,
  ): Readonly<Lift> {
    if (blend <= 0 || blend >= 1) {
      this.fresh = false;

      return this.lift;
    }

    if (
      !this.fresh ||
      path !== this.path ||
      layout.width !== this.width ||
      layout.height !== this.height
    ) {
      liftFor(hero, framed, path, this.lift);
      this.fresh = true;
      this.path = path;
      this.width = layout.width;
      this.height = layout.height;
    }

    return this.lift;
  }
}

const NO_LIFT: Readonly<Lift> = Object.freeze(makeLift());
const sharedLift = makeLift();

export function flightOrbit(
  hero: Readonly<Orbit>,
  framed: Readonly<Orbit>,
  blend: number,
  path: FlightPath | undefined,
  out: Orbit = makeOrbit(),
  lift?: Readonly<Lift>,
): Orbit {
  const flying = blend > 0 && blend < 1;
  const bow = flying ? Math.sin(Math.PI * blend) : 0;
  const swing = path === "join" ? 1.1 : 0;
  const { reach, rise } = flying
    ? (lift ?? liftFor(hero, framed, path, sharedLift))
    : NO_LIFT;

  out.az = mix(hero.az, framed.az, blend) + swing * bow;
  out.dist = mix(hero.dist, framed.dist, blend) + reach * bow;
  out.height = Math.max(
    LOWEST_CAMERA,
    mix(hero.height, framed.height, blend) + rise * bow,
  );

  return out;
}

const LIFT_SAMPLES = 32;
const SAMPLED_BLENDS = Array.from(
  { length: LIFT_SAMPLES - 1 },
  (_, i) => (i + 1) / LIFT_SAMPLES,
);
const SAMPLED_BOWS = SAMPLED_BLENDS.map((blend) => Math.sin(Math.PI * blend));

function canopyFloor(dist: number): number {
  return Math.max(
    LOWEST_CAMERA,
    Math.min(OVER_THE_CANOPY, (dist - UNDER_THE_PINES) * CANOPY_RISE),
  );
}

function clearingLift(
  hero: Readonly<Orbit>,
  framed: Readonly<Orbit>,
  reach: number,
  lift: number,
): number {
  let most = 0;

  for (let i = 0; i < SAMPLED_BOWS.length; i++) {
    const blend = SAMPLED_BLENDS[i] ?? 0;
    const bow = SAMPLED_BOWS[i] ?? 1;
    const dist = mix(hero.dist, framed.dist, blend) + reach * bow;
    const height = mix(hero.height, framed.height, blend) + lift * bow;

    most = Math.max(most, (canopyFloor(dist) - height) / bow);
  }

  return most;
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
