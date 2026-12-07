/**
 * Randomness for the game. The engine takes an `Rng` instead of reaching for
 * a global, so tests and e2e runs can fix the seed.
 */

import { secureRandomInt } from "@/server/room/code";

export interface Rng {
  /** Uniform integer in [0, max). */
  int(max: number): number;
}

/** The real thing: the platform's secure random source. */
export const cryptoRng: Rng = { int: secureRandomInt };

/**
 * A repeatable `Rng` for tests (mulberry32). Not secure: never use it for a
 * real game.
 */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;

  return {
    int(max) {
      a = (a + 0x6d_2b_79_f5) >>> 0;
      let t = a;

      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      const unit = ((t ^ (t >>> 14)) >>> 0) / 0x1_00_00_00_00;

      return Math.floor(unit * max);
    },
  };
}

/** A shuffled copy. The input is left alone. */
export function shuffle<T>(items: ReadonlyArray<T>, rng: Rng): Array<T> {
  const pool = [...items];
  const out: Array<T> = [];

  while (pool.length > 0) {
    out.push(...pool.splice(rng.int(pool.length), 1));
  }

  return out;
}
