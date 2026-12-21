#!/usr/bin/env node

import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, realpathSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import {
  ALL,
  GAME_GROUPS,
  GROUPS,
  SHARED_RUNNERS,
  WIDTHS,
} from "../e2e/evidence-map.ts";

const VISUAL = /^src\/(components|styles|routes\/(?!api\/))/;
const UNIT_TEST = /\.test\.(ts|tsx|mjs)$/;
const WIDE = 1440;

const escape = (text) => text.replaceAll(/[.+?^$()|[\]\\]/g, String.raw`\$&`);

function globToRegExp(glob) {
  let source = "";

  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];

    if (c === "*" && glob[i + 1] === "*") {
      source += glob[i + 2] === "/" ? "(?:.*/)?" : ".*";
      i += glob[i + 2] === "/" ? 2 : 1;
    } else if (c === "*") {
      source += "[^/]*";
    } else if (c === "{") {
      const end = glob.indexOf("}", i);

      source += `(?:${glob
        .slice(i + 1, end)
        .split(",")
        .map(escape)
        .join("|")})`;
      i = end;
    } else {
      source += escape(c);
    }
  }

  return new RegExp(`^${source}$`);
}

export function matches(glob, file) {
  return globToRegExp(glob).test(file);
}

export function selectGroups(files, map = { all: ALL, groups: GROUPS }) {
  const names = Object.keys(map.groups);
  const why = [];
  const mapped = new Set();
  let everything = null;

  for (const file of files) {
    if (UNIT_TEST.test(file)) {
      continue;
    }

    const hit = names.filter((name) =>
      map.groups[name].some((glob) => matches(glob, file)),
    );

    for (const name of hit) {
      mapped.add(name);
    }

    if (map.all.some((glob) => matches(glob, file))) {
      why.push({ file, groups: names, reason: "shared by every screen" });
      everything ??= file;
      continue;
    }

    if (hit.length > 0) {
      why.push({ file, groups: hit, reason: "mapped" });
    } else if (VISUAL.test(file)) {
      why.push({ file, groups: names, reason: "not in the map" });
      everything ??= file;
    }
  }

  const chosen = new Set(why.flatMap((w) => w.groups));

  return {
    groups: names.filter((n) => chosen.has(n)),
    direct: names.filter((n) => mapped.has(n)),
    why,
    everything,
  };
}

export function grepFor(groups) {
  return groups.length === 0 ? "" : `(${groups.join("|")})(?=\\s|$)`;
}

export function runnersFor(groups, direct = []) {
  const placed = new Set([
    ...GAME_GROUPS,
    ...Object.values(SHARED_RUNNERS).flat(),
  ]);
  const shared = [
    ["pages", groups.filter((g) => !placed.has(g))],
    ...Object.entries(SHARED_RUNNERS).map(([name, set]) => [
      name,
      groups.filter((g) => set.includes(g)),
    ]),
  ].flatMap(([name, set]) =>
    set.length === 0
      ? []
      : [
          {
            name,
            grep: grepFor(set),
            workers: 2,
            direct: set.some((g) => direct.includes(g)),
          },
        ],
  );
  const games = groups
    .filter((g) => GAME_GROUPS.includes(g))
    .flatMap((g) =>
      WIDTHS.map((width) => ({
        name: `${g.slice(1)}-${width}`,
        grep: `^(?=.* ${width} )(?=.*${g}(?:\\s|$))`,
        workers: width === WIDE ? 1 : 2,
        direct: direct.includes(g),
      })),
    );

  return [...shared, ...games];
}

export function summarize({ groups, why, everything }) {
  if (groups.length === 0) {
    return "No screens changed: no changed file is drawn on a screen, so no screenshots were taken.";
  }

  const lines = [
    everything
      ? `Every group ran: \`${everything}\` ${why.find((w) => w.file === everything)?.reason}.`
      : `Groups run: ${groups.map((g) => `\`${g}\``).join(", ")}.`,
    "",
    "<details><summary>Changed files that chose them</summary>",
    "",
    ...why.map(
      (w) =>
        `- \`${w.file}\`: ${w.reason === "mapped" ? w.groups.map((g) => `\`${g}\``).join(", ") : `all (${w.reason})`}`,
    ),
    "",
    "</details>",
  ];

  return lines.join("\n");
}

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
}

export function changedFiles(base, cwd = process.cwd()) {
  const [mergeBase] = execFileSync("git", ["merge-base", base, "HEAD"], {
    cwd,
    encoding: "utf8",
  }).split("\n");

  return [
    ...new Set([
      ...git(cwd, "diff", "--name-only", "--no-renames", "-z", mergeBase),
      ...git(cwd, "ls-files", "--others", "--exclude-standard", "-z"),
    ]),
  ].toSorted((a, b) => a.localeCompare(b));
}

function main(argv) {
  const at = argv.indexOf("--base");
  const base = at === -1 ? "origin/main" : argv[at + 1];
  const selection = selectGroups(changedFiles(base));
  const grep = grepFor(selection.groups);
  const summary = summarize(selection);

  console.log(summary);

  if (process.env.GITHUB_OUTPUT) {
    const end = `EOF_${randomBytes(8).toString("hex")}`;

    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `grep=${grep}\nrunners=${JSON.stringify(runnersFor(selection.groups, selection.direct))}\nsummary<<${end}\n${summary}\n${end}\n`,
    );
  }

  if (argv.includes("--run") && grep) {
    const run = spawnSync(
      "pnpm",
      ["exec", "playwright", "test", "--project=screenshots", "--grep", grep],
      { stdio: "inherit" },
    );

    process.exitCode = run.status ?? 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  main(process.argv.slice(2));
}
