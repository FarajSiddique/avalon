#!/usr/bin/env node

import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  ALL,
  GAME_GROUPS,
  GROUPS,
  SHARED_RUNNERS,
  WIDTHS,
} from "../e2e/evidence-map.ts";

const VISUAL = /^src\/(client|components|styles|routes\/(?!api\/))/;
const SHOTS = /^e2e\/[^/]+\.shots\.ts$/;
const MAP_FILE = "e2e/evidence-map.ts";
const SELECTOR = "scripts/evidence-select.mjs";
const MAP_RESHAPED = "the map changed in a way that touches every group";
const MAP_UNCOMPARED = "the map changed and its old version was not compared";
const UNLISTED = "Git could not list the changed files";
const GROUP_GONE = "its group left the map";
const RUNS_EVERYTHING = new Set([
  "shared by every screen",
  "not in the map",
  GROUP_GONE,
  MAP_RESHAPED,
  MAP_UNCOMPARED,
]);
const UNIT_TEST = /\.test\.(ts|tsx|mjs)$/;
const UNIT_FIXTURE = new Set(["src/components/three/test-canvas.ts"]);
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

const json = (value) => JSON.stringify(value ?? null);

function runnerOf(map, name) {
  return (
    Object.entries(map.SHARED_RUNNERS ?? {}).find(([, set]) =>
      set.includes(name),
    )?.[0] ?? null
  );
}

export function mapEdit(before, after) {
  const names = Object.keys(after.GROUPS);

  if (!before) {
    return { groups: names, everything: false };
  }

  const known = new Set(["ALL", "GROUPS", "GAME_GROUPS", "SHARED_RUNNERS"]);
  const exports = new Set([...Object.keys(before), ...Object.keys(after)]);
  const reshaped = [...exports].some(
    (name) => !known.has(name) && json(before[name]) !== json(after[name]),
  );

  if (reshaped) {
    return { groups: names, everything: true };
  }

  const wasGame = new Set(before.GAME_GROUPS);
  const isGame = new Set(after.GAME_GROUPS);

  return {
    groups: names.filter(
      (name) =>
        json(before.GROUPS[name]) !== json(after.GROUPS[name]) ||
        wasGame.has(name) !== isGame.has(name) ||
        runnerOf(before, name) !== runnerOf(after, name),
    ),
    everything: false,
  };
}

function mapReason(edit) {
  if (!edit) {
    return MAP_UNCOMPARED;
  }

  return edit.everything ? MAP_RESHAPED : "its map entry changed or was added";
}

export function selectGroups(
  files,
  map = { all: ALL, groups: GROUPS },
  edit = null,
) {
  const names = Object.keys(map.groups);
  const before = (file) => (file === SELECTOR ? undefined : map.before);
  const shared = (file) => [...map.all, ...(before(file)?.all ?? [])];
  const globsOf = (name, file) => [
    ...map.groups[name],
    ...(before(file)?.groups?.[name] ?? []),
  ];
  const goneHit = (file) =>
    Object.entries(before(file)?.groups ?? {}).some(
      ([name, globs]) =>
        !Object.hasOwn(map.groups, name) &&
        globs.some((glob) => matches(glob, file)),
    );
  const why = [];
  const mapped = new Set();
  let everything = null;

  for (const file of files) {
    if (UNIT_TEST.test(file) || UNIT_FIXTURE.has(file)) {
      continue;
    }

    if (file === MAP_FILE) {
      const groups = edit && !edit.everything ? edit.groups : names;

      if (edit) {
        for (const name of edit.groups) {
          mapped.add(name);
        }
      }

      why.push({ file, groups, reason: mapReason(edit) });

      if (!edit || edit.everything) {
        everything ??= file;
      }

      continue;
    }

    const hit = names.filter((name) =>
      globsOf(name, file).some((glob) => matches(glob, file)),
    );

    for (const name of hit) {
      mapped.add(name);
    }

    if (shared(file).some((glob) => matches(glob, file))) {
      why.push({ file, groups: names, reason: "shared by every screen" });
      everything ??= file;
      continue;
    }

    if (goneHit(file)) {
      why.push({ file, groups: names, reason: GROUP_GONE });
      everything ??= file;
    } else if (hit.length > 0) {
      why.push({ file, groups: hit, reason: "mapped" });
    } else if (VISUAL.test(file) || SHOTS.test(file)) {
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

export function runnersFor(
  groups,
  direct = [],
  { gameGroups = GAME_GROUPS, widths = WIDTHS } = {},
) {
  const placed = new Set([
    ...gameGroups,
    ...Object.values(SHARED_RUNNERS).flat(),
  ]);
  const shared = [
    ["pages", groups.filter((g) => !placed.has(g))],
    ...Object.entries(SHARED_RUNNERS).map(([name, set]) => [
      name,
      groups.filter((g) => set.includes(g) && !gameGroups.includes(g)),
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
    .filter((g) => gameGroups.includes(g))
    .flatMap((g) =>
      widths.map((width) => ({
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
    everything && !why.some((w) => w.file === everything)
      ? `Every group ran: ${everything}.`
      : everything
        ? `Every group ran: \`${everything}\` ${why.find((w) => w.file === everything)?.reason}.`
        : `Groups run: ${groups.map((g) => `\`${g}\``).join(", ")}.`,
    "",
    "<details><summary>Changed files that chose them</summary>",
    "",
    ...why.map(
      (w) =>
        `- \`${w.file}\`: ${RUNS_EVERYTHING.has(w.reason) ? `all (${w.reason})` : `${w.groups.map((g) => `\`${g}\``).join(", ") || "none"}${w.reason === "mapped" ? "" : ` (${w.reason})`}`}`,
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

export function mergeBaseOf(base, cwd = process.cwd()) {
  return execFileSync("git", ["merge-base", base, "HEAD"], {
    cwd,
    encoding: "utf8",
  }).trim();
}

export async function mapAt(revision, cwd = process.cwd()) {
  let source;

  try {
    source = execFileSync("git", ["show", `${revision}:${MAP_FILE}`], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }

  const dir = mkdtempSync(path.join(tmpdir(), "evidence-map-"));
  const file = path.join(dir, "evidence-map.ts");

  writeFileSync(file, source);

  try {
    return { ...(await import(pathToFileURL(file).href)) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function changedFiles(base, cwd = process.cwd()) {
  const mergeBase = mergeBaseOf(base, cwd);

  return [
    ...new Set([
      ...git(cwd, "diff", "--name-only", "--no-renames", "-z", mergeBase),
      ...git(cwd, "ls-files", "--others", "--exclude-standard", "-z"),
    ]),
  ].toSorted((a, b) => a.localeCompare(b));
}

const warnEveryGroup = (what, error) =>
  console.warn(
    `${what}, so every group runs: ${error instanceof Error ? error.message : String(error)}`,
  );

export function everyGroup(why = UNLISTED) {
  const groups = Object.keys(GROUPS);

  return { groups, direct: [], why: [], everything: why };
}

export async function selectFor(base, cwd = process.cwd()) {
  let files;
  let mergeBase;

  try {
    mergeBase = mergeBaseOf(base, cwd);
    files = changedFiles(base, cwd);
  } catch (error) {
    warnEveryGroup(UNLISTED, error);

    return everyGroup();
  }

  const head = { all: ALL, groups: GROUPS };

  if (!files.includes(MAP_FILE)) {
    return selectGroups(files, head);
  }

  try {
    const before = await mapAt(mergeBase, cwd);
    const edit = mapEdit(before, {
      ...(await import(new URL(`../${MAP_FILE}`, import.meta.url).href)),
    });

    return selectGroups(
      files,
      before
        ? { ...head, before: { all: before.ALL, groups: before.GROUPS } }
        : head,
      edit,
    );
  } catch (error) {
    warnEveryGroup(
      `Could not compare ${MAP_FILE} with its version at the merge base`,
      error,
    );

    return selectGroups(files, head);
  }
}

async function main(argv) {
  const at = argv.indexOf("--base");
  const base = at === -1 ? "origin/main" : argv[at + 1];
  const selection = await selectFor(base);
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
      process.execPath,
      [
        "scripts/browser-turn.mjs",
        "--whole-suite",
        "--project=screenshots",
        "--grep",
        grep,
      ],
      { stdio: "inherit" },
    );

    process.exitCode = run.status ?? 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  await main(process.argv.slice(2));
}
