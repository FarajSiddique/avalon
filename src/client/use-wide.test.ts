import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WIDE_QUERY } from "./use-wide";

const root = path.resolve(import.meta.dirname, "../..");

const skip = new Set([
  "node_modules",
  "dist",
  ".git",
  ".wrangler",
  ".tanstack",
  "playwright-report",
  "test-results",
]);

function sourceFiles(dir: string, found: Array<string> = []): Array<string> {
  for (const name of readdirSync(dir)) {
    if (skip.has(name)) {
      continue;
    }

    const full = path.join(dir, name);

    if (statSync(full).isDirectory()) {
      sourceFiles(full, found);
    } else if (/\.(ts|tsx)$/.test(name)) {
      found.push(full);
    }
  }

  return found;
}

describe("the wide breakpoint is one hook", () => {
  it("is written only in use-wide.ts", () => {
    const owner = path.join(root, "src/client/use-wide.ts");
    const copies = sourceFiles(root)
      .filter(
        (file) =>
          file !== owner && readFileSync(file, "utf8").includes(WIDE_QUERY),
      )
      .map((file) => path.relative(root, file));

    expect(
      copies,
      `Use useWide from @/client/use-wide instead of writing ${WIDE_QUERY} in TypeScript.`,
    ).toEqual([]);
  });
});
