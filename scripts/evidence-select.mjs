#!/usr/bin/env node
/**
 * Picks the screenshot groups a branch's changes affect (see
 * e2e/evidence-map.ts).
 *
 *   node scripts/evidence-select.mjs [--base REF]   print the groups and why
 *   pnpm screenshots:changed [--base REF]           run only those groups
 *
 * The changes are every file that differs between the merge base with REF
 * (default origin/main) and the working tree, untracked files included. In
 * CI, with GITHUB_OUTPUT set, it also writes the outputs `grep` (empty when
 * no group runs) and `summary` (Markdown for the evidence comment).
 */

import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, realpathSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { ALL, GROUPS } from "../e2e/evidence-map.ts";

/** Folders whose files are drawn on some screen (the /api routes are not). */
const VISUAL = /^src\/(components|styles|routes\/(?!api\/))/;
/** Unit tests draw nothing, wherever they sit. */
const UNIT_TEST = /\.test\.(ts|tsx|mjs)$/;

const escape = (text) => text.replaceAll(/[.+?^$()|[\]\\]/g, String.raw`\$&`);

function globToRegExp(glob) {
  let source = "";

  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];

    if (c === "*" && glob[i + 1] === "*") {
      // `**/` is zero or more folders; a trailing `**` is anything.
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

/**
 * The groups these changed files affect, and why. `everything` names the
 * first file that runs every group, or is null.
 */
export function selectGroups(files, map = { all: ALL, groups: GROUPS }) {
  const names = Object.keys(map.groups);
  const why = [];
  let everything = null;

  for (const file of files) {
    if (UNIT_TEST.test(file)) {
      continue;
    }

    if (map.all.some((glob) => matches(glob, file))) {
      why.push({ file, groups: names, reason: "shared by every screen" });
      everything ??= file;
      continue;
    }

    const hit = names.filter((name) =>
      map.groups[name].some((glob) => matches(glob, file)),
    );

    if (hit.length > 0) {
      why.push({ file, groups: hit, reason: "mapped" });
    } else if (VISUAL.test(file)) {
      why.push({ file, groups: names, reason: "not in the map" });
      everything ??= file;
    }
  }

  const chosen = new Set(why.flatMap((w) => w.groups));

  return { groups: names.filter((n) => chosen.has(n)), why, everything };
}

/** A `--grep` pattern for these tags, or "" for none. */
export function grepFor(groups) {
  return groups.length === 0 ? "" : `(${groups.join("|")})(?=\\s|$)`;
}

/** Markdown for the evidence comment. */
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

/** Git's output split on NUL, so no path is quoted or escaped. */
function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
}

/**
 * Every path that differs between the merge base with `base` and the working
 * tree, untracked files included. A move lists both its old and new path.
 */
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
      `grep=${grep}\nsummary<<${end}\n${summary}\n${end}\n`,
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

// Not `import.meta.main`: Node 24.0 and 24.1 lack it.
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  main(process.argv.slice(2));
}
