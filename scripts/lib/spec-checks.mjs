import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const LEGACY_SPECS = new Set(["3", "4"]);

const TEST_FILE = /\.(test\.tsx?|test\.mjs|e2e\.ts)$/;
const SPEC_TITLE = /^# Phase (\S+) spec\b/m;
const CHECK_ITEM = /^(\d+)\. /;

export function specId(markdown) {
  return SPEC_TITLE.exec(markdown)?.[1] ?? null;
}

export function numberedChecks(markdown) {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line.startsWith("**Checks"));

  if (start === -1) {
    return [];
  }

  const numbers = [];

  for (const line of lines.slice(start + 1)) {
    if (/^(#|---|\*\*)/.test(line)) {
      break;
    }

    const item = CHECK_ITEM.exec(line);

    if (item) {
      numbers.push(Number(item[1]));
    }
  }

  return numbers;
}

export function markersIn(source, id) {
  const pattern = new RegExp(`@${id}-check-(\\d+)\\b`, "g");

  return [...source.matchAll(pattern)].map((match) => Number(match[1]));
}

export function problems(specs, tests) {
  const found = [];

  for (const spec of specs) {
    const id = specId(spec.text);

    if (id === null || LEGACY_SPECS.has(id)) {
      continue;
    }

    const checks = numberedChecks(spec.text);

    if (checks.length === 0) {
      found.push(
        `${spec.path} is the Phase ${id} spec but has no numbered **Checks** list. Number each check ("1. **Name**: ...") so a test can name it with @${id}-check-N.`,
      );
      continue;
    }

    const named = new Map();

    for (const test of tests) {
      for (const number of markersIn(test.text, id)) {
        named.set(number, [...(named.get(number) ?? []), test.path]);
      }
    }

    for (const number of checks) {
      if (!named.has(number)) {
        found.push(
          `${spec.path} check ${number} has no test. Add the tag @${id}-check-${number} to the test that proves it (a Playwright tag, or the end of a Vitest title).`,
        );
      }
    }

    for (const [number, paths] of named) {
      if (!checks.includes(number)) {
        found.push(
          `@${id}-check-${number} in ${paths.join(", ")} names a check that ${spec.path} does not have.`,
        );
      }
    }
  }

  return found;
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      return entry.name === "node_modules" ? [] : walk(full);
    }

    return [full];
  });
}

export function readRepo(root) {
  const read = (file) => ({
    path: path.relative(root, file),
    text: readFileSync(file, "utf8"),
  });
  const specs = walk(path.join(root, "docs", "plans")).flatMap((file) =>
    file.endsWith(".md") ? [read(file)] : [],
  );
  const tests = ["src", "e2e", "scripts"]
    .flatMap((dir) => walk(path.join(root, dir)))
    .flatMap((file) => (TEST_FILE.test(file) ? [read(file)] : []));

  return { specs, tests };
}
