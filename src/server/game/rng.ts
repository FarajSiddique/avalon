import { secureRandomInt } from "@/server/room/code";

export interface Rng {
  int(max: number): number;
}

export const cryptoRng: Rng = { int: secureRandomInt };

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

export function rngFromSeed(seed: string | undefined): Rng {
  if (seed === undefined || seed.trim() === "") {
    return cryptoRng;
  }

  const n = Number(seed);

  if (!Number.isSafeInteger(n)) {
    throw new Error(`AVALON_SEED must be a whole number, not "${seed}"`);
  }

  return seededRng(n);
}

export function shuffle<T>(items: ReadonlyArray<T>, rng: Rng): Array<T> {
  const pool = [...items];
  const out: Array<T> = [];

  while (pool.length > 0) {
    out.push(...pool.splice(rng.int(pool.length), 1));
  }

  return out;
}
