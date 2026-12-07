import { describe, expect, it } from "vitest";
import { cryptoRng, rngFromSeed, seededRng, shuffle } from "./rng";

function draw(seed: number) {
  const rng = seededRng(seed);

  return Array.from({ length: 20 }, () => rng.int(1000));
}

describe("seededRng", () => {
  it("repeats for the same seed and differs for another", () => {
    expect(draw(7)).toEqual(draw(7));
    expect(draw(7)).not.toEqual(draw(8));
  });

  it.each([seededRng(1), cryptoRng])("stays in [0, max)", (rng) => {
    for (let i = 0; i < 2000; i += 1) {
      const n = rng.int(7);

      expect(Number.isInteger(n) && n >= 0 && n < 7).toBe(true);
    }
  });

  it("reaches every value", () => {
    const rng = seededRng(3);
    const seen = new Set(Array.from({ length: 500 }, () => rng.int(10)));

    expect(seen.size).toBe(10);
  });
});

describe("shuffle", () => {
  it("returns a permutation and leaves the input alone", () => {
    const input = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8]);
    const out = shuffle(input, seededRng(42));

    expect(out).not.toBe(input);
    expect([...out].sort((a, b) => a - b)).toEqual([...input]);
  });

  it("is repeatable with the same seed", () => {
    const items = ["a", "b", "c", "d", "e", "f"];

    expect(shuffle(items, seededRng(9))).toEqual(shuffle(items, seededRng(9)));
  });
});

describe("rngFromSeed (AVALON_SEED)", () => {
  it.each([undefined, "", "  "])("uses crypto for %j", (seed) => {
    expect(rngFromSeed(seed)).toBe(cryptoRng);
  });

  it("uses the seeded Rng for a whole number", () => {
    const fromSeed = rngFromSeed("42");
    const seeded = seededRng(42);

    expect(Array.from({ length: 10 }, () => fromSeed.int(100))).toEqual(
      Array.from({ length: 10 }, () => seeded.int(100)),
    );
  });

  it.each(["abc", "1.5"])("throws on %j", (seed) => {
    expect(() => rngFromSeed(seed)).toThrow("AVALON_SEED");
  });
});
