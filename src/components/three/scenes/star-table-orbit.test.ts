import { describe, expect, it } from "vitest";
import { flightOrbit, heroOrbit, PINE_CLEARANCE } from "./star-table-orbit";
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
