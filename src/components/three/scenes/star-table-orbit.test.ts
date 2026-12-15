import { describe, expect, it } from "vitest";
import type { Layout } from "../types";
import {
  flightOrbit,
  heroOrbit,
  LiftLatch,
  liftFor,
  PINE_CLEARANCE,
} from "./star-table-orbit";
import { CAMERA_CLEARANCE } from "./vale";

const PATHS = [undefined, "create", "join", "back"] as const;
const STEPS = 200;

describe("camera flights", () => {
  it("keeps every flight between shots inside the forest ring inside it, without a plateau", () => {
    const ring = CAMERA_CLEARANCE - PINE_CLEARANCE;

    for (const aspect of [0.46, 1.6]) {
      const hero = heroOrbit(0, { x: 0, y: 0 }, aspect);

      for (const dist of [10, 14.5, 15.5, 21]) {
        for (const path of PATHS) {
          const framed = { az: 0.4, dist, height: 6.35 };
          let before = flightOrbit(hero, framed, 0, path).dist;
          let still = 0;

          for (let step = 1; step <= STEPS; step++) {
            const now = flightOrbit(hero, framed, step / STEPS, path).dist;

            expect(now).toBeLessThanOrEqual(ring + 1e-9);
            still = Math.abs(now - before) < 1e-9 ? still + 1 : 0;
            expect(still).toBeLessThan(STEPS / 10);
            before = now;
          }
        }
      }
    }
  });

  it("keeps the full outward swing on wide screens", () => {
    const hero = heroOrbit(0, { x: 0, y: 0 }, 1.6);
    const lobby = { az: 0, dist: 14.5, height: 11.5 };

    expect(flightOrbit(hero, lobby, 0.5, "back").dist).toBeCloseTo(
      (hero.dist + lobby.dist) / 2 + 3,
    );
  });
});

describe("the lift latch", () => {
  const phone: Layout = { width: 390, height: 844, aspect: 0.46, wide: false };
  const table = { az: 0.4, dist: 21, height: 6.35 };
  const low = heroOrbit(0, { x: 0, y: -1 }, phone.aspect);
  const high = heroOrbit(0, { x: 0, y: 1 }, phone.aspect);

  it("sees a different lift from a low and a high start", () => {
    expect(liftFor(low, table, "join").rise).not.toBeCloseTo(
      liftFor(high, table, "join").rise,
    );
  });

  it("holds the first frame's lift while the start drifts", () => {
    const latch = new LiftLatch();
    const first = { ...latch.latch(low, table, 0.1, "join", phone) };

    expect(first).toEqual(liftFor(low, table, "join"));
    expect(latch.latch(high, table, 0.5, "join", phone)).toEqual(first);
  });

  it("gives the next flight its own lift", () => {
    const latch = new LiftLatch();

    latch.latch(low, table, 0.5, "join", phone);
    latch.latch(low, table, 1, "join", phone);

    expect(latch.latch(high, table, 0.1, "join", phone)).toEqual(
      liftFor(high, table, "join"),
    );

    latch.latch(high, table, 0, "join", phone);

    expect(latch.latch(low, table, 0.9, "join", phone)).toEqual(
      liftFor(low, table, "join"),
    );
  });

  it("works the lift out again when the path changes", () => {
    const latch = new LiftLatch();

    latch.latch(low, table, 0.3, "join", phone);

    expect(latch.latch(low, table, 0.4, "back", phone)).toEqual(
      liftFor(low, table, "back"),
    );
  });

  it("works the lift out again when the screen's width or height changes", () => {
    const latch = new LiftLatch();
    const wider = { ...phone, width: 430 };
    const taller = { ...wider, height: 932 };

    latch.latch(low, table, 0.3, "join", phone);

    expect(latch.latch(high, table, 0.4, "join", wider)).toEqual(
      liftFor(high, table, "join"),
    );
    expect(latch.latch(low, table, 0.5, "join", taller)).toEqual(
      liftFor(low, table, "join"),
    );
  });
});
