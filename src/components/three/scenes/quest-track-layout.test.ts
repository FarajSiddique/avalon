import { describe, expect, it } from "vitest";
import {
  MOON_RING,
  MOON_SIZE,
  moonFace,
  moonSpot,
  screenSide,
  STONE_RING,
  STONE_SIZE,
  stoneLooks,
  stoneSpot,
  trackSignature,
} from "./quest-track-layout";

const seats = [0, 0.7, Math.PI / 2, 2.4, Math.PI, -1.3, 5.9];

function towardCamera(youAz: number, x: number, z: number): number {
  return x * Math.sin(youAz) + z * Math.cos(youAz);
}

describe("the quest moons' places", () => {
  it.each(seats)("lie on the far side of the fire from seat %f", (youAz) => {
    for (let i = 0; i < 5; i += 1) {
      const at = moonSpot(youAz, i);

      expect(Math.hypot(at.x, at.z)).toBeCloseTo(MOON_RING, 6);
      expect(towardCamera(youAz, at.x, at.z)).toBeLessThan(-MOON_RING * 0.75);
    }
  });

  it.each(seats)("read Quest 1 to 5 left to right from seat %f", (youAz) => {
    const sides = [0, 1, 2, 3, 4].map((i) =>
      screenSide(youAz, moonSpot(youAz, i)),
    );

    for (let i = 1; i < sides.length; i += 1) {
      expect(sides[i]).toBeGreaterThan(sides[i - 1] ?? Infinity);
    }

    expect(sides[2]).toBeCloseTo(0, 6);
  });

  it("never touch each other", () => {
    for (let i = 1; i < 5; i += 1) {
      const a = moonSpot(1, i - 1);
      const b = moonSpot(1, i);

      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(MOON_SIZE * 2);
    }
  });

  it("stay inside the inlay ring and outside the card arc's reach", () => {
    expect(MOON_RING + MOON_SIZE).toBeLessThan(2.86);
    expect(MOON_RING - MOON_SIZE).toBeGreaterThan(STONE_RING + STONE_SIZE);
  });
});

describe("the rejection stones' places", () => {
  it.each(seats)(
    "sit on the far side, left to right, from seat %f",
    (youAz) => {
      const sides = [0, 1, 2, 3, 4].map((i) => {
        const at = stoneSpot(youAz, i);

        expect(Math.hypot(at.x, at.z)).toBeCloseTo(STONE_RING, 6);
        expect(towardCamera(youAz, at.x, at.z)).toBeLessThan(0);

        return screenSide(youAz, at);
      });

      for (let i = 1; i < sides.length; i += 1) {
        expect(sides[i]).toBeGreaterThan(sides[i - 1] ?? Infinity);
      }
    },
  );

  it("stay clear of the waiting ring round the fire", () => {
    expect(STONE_RING - STONE_SIZE * 1.42).toBeGreaterThan(1.25);
  });
});

describe("a quest moon's face", () => {
  it("engraves the team size on a quest to come, dim", () => {
    expect(
      moonFace({ state: "upcoming", teamSize: 3, twoFails: false }),
    ).toMatchObject({ tone: "dim", sigil: "numeral", numeral: 3, rims: 1 });
  });

  it("lights the current quest with the same numeral", () => {
    expect(
      moonFace({ state: "current", teamSize: 4, twoFails: false }),
    ).toMatchObject({ tone: "lit", sigil: "numeral", numeral: 4 });
  });

  it("gives a success a check and a fail a crack and a cross", () => {
    expect(
      moonFace({ state: "success", teamSize: 2, twoFails: false }),
    ).toMatchObject({ tone: "success", sigil: "check", numeral: null });
    expect(
      moonFace({ state: "fail", teamSize: 2, twoFails: false }),
    ).toMatchObject({ tone: "fail", sigil: "cross", crack: true });
  });

  it("leaves a quest never played dark and empty", () => {
    expect(
      moonFace({ state: "unplayed", teamSize: 5, twoFails: true }),
    ).toMatchObject({ tone: "dark", sigil: "none", numeral: null, rims: 2 });
  });

  it("draws a double rim on a two-fail quest in every state", () => {
    for (const state of ["upcoming", "current", "success", "fail"] as const) {
      expect(moonFace({ state, teamSize: 4, twoFails: true }).rims).toBe(2);
    }
  });

  it("shares one face between moons that look the same", () => {
    const a = moonFace({ state: "upcoming", teamSize: 3, twoFails: true });
    const b = moonFace({ state: "upcoming", teamSize: 3, twoFails: false });
    const c = moonFace({ state: "current", teamSize: 3, twoFails: false });

    expect(a.key).toBe(b.key);
    expect(a.key).not.toBe(c.key);
  });
});

describe("the rejection stones' looks", () => {
  it("are all hollow with no rejections", () => {
    expect(stoneLooks(0)).toEqual([
      "empty",
      "empty",
      "empty",
      "empty",
      "empty",
    ]);
  });

  it("hold an ember for each rejection", () => {
    expect(stoneLooks(2)).toEqual([
      "ember",
      "ember",
      "empty",
      "empty",
      "empty",
    ]);
  });

  it("light the last stone as a warning at four", () => {
    expect(stoneLooks(4)).toEqual([
      "ember",
      "ember",
      "ember",
      "ember",
      "warning",
    ]);
  });

  it("fill all five on a five-rejection loss", () => {
    expect(stoneLooks(5)).toEqual(Array(5).fill("ember"));
  });
});

function sample() {
  return {
    moons: [{ state: "current" as const, teamSize: 2, twoFails: false }],
    rejections: 1,
  };
}

describe("the track signature", () => {
  it("is the same for equal values in new objects", () => {
    expect(trackSignature(sample())).toBe(trackSignature(sample()));
    expect(trackSignature(null)).toBe("");
  });
});
