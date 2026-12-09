import { readFileSync } from "node:fs";
import { Color } from "three";
import { describe, expect, it } from "vitest";
import { EVIL_POOL_OPACITY } from "./table-play";

const BLOOM_THRESHOLD = 0.7;
const FLOOR_MARGIN = 0.2;
const tokens = readFileSync("src/styles/tokens.css", "utf8");

function resolve(name: string): string {
  const found = new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)?.[1]?.trim();

  if (!found) {
    throw new Error(`No ${name} token`);
  }

  const inner = /^var\((--[\w-]+)\)$/.exec(found)?.[1];

  return inner ? resolve(inner) : found;
}

describe("the Evil ground pool", () => {
  it("stays under the bloom threshold on both endings", () => {
    const color = new Color(resolve("--art-evil"));
    const luminance = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
    const peak = Math.max(EVIL_POOL_OPACITY.good, EVIL_POOL_OPACITY.evil);

    expect(luminance).toBeGreaterThan(0.3);
    expect(luminance * peak + FLOOR_MARGIN).toBeLessThan(BLOOM_THRESHOLD);
  });
});
