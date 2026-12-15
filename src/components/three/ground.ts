import { fbm2 } from "./kit";

export const GROUND_SIZE = 180;
export const GROUND_SEGMENTS = 90;
const CELL = GROUND_SIZE / GROUND_SEGMENTS;
const HALF = GROUND_SIZE / 2;

export function groundHeight(x: number, z: number): number {
  const d = Math.hypot(x, z);
  const rise = d > 16 ? Math.min(6, (d - 16) * 0.12) : 0;

  return (fbm2(x * 0.12, z * 0.12) - 0.5) * 0.7 + rise;
}

function gridLines(from: number, to: number): Array<number> {
  const first = Math.floor((from + HALF) / CELL);
  const last = Math.ceil((to + HALF) / CELL);

  return Array.from(
    { length: last - first + 1 },
    (_, k) => (first + k) * CELL - HALF,
  );
}

export function highestGround(x: number, z: number, radius: number): number {
  const zs = gridLines(z - radius, z + radius);

  return Math.max(
    ...gridLines(x - radius, x + radius).flatMap((gx) =>
      zs.map((gz) => groundHeight(gx, gz)),
    ),
  );
}
