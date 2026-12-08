import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import ts from "typescript";
import {
  BASELINE_PATH,
  countComments,
  findComments,
  oxlintLints,
  readBaseline,
  trackedFiles,
} from "./lib/comments.mjs";

function blocksOf(path, text) {
  const blocks = [];

  for (const comment of findComments(path, text)) {
    const previous = blocks.at(-1);
    const isLine = !comment.text.startsWith("/*");
    const joins =
      previous &&
      isLine &&
      previous.isLine &&
      !comment.directive &&
      !previous.directive &&
      comment.line === previous.endLine + 1 &&
      /^\s*$/.test(text.slice(previous.end, comment.start).replace(/\n/, ""));

    if (joins) {
      previous.end = comment.end;
      previous.endLine = comment.endLine;
      previous.text += `\n${comment.text}`;
      previous.ranges.push([comment.start, comment.end]);
    } else {
      blocks.push({
        ...comment,
        isLine,
        ranges: [[comment.start, comment.end]],
      });
    }
  }

  return blocks.map(({ isLine: _isLine, ...block }) => ({
    id: `${path}:${block.line}`,
    file: path,
    ...block,
  }));
}

function inventory() {
  const blocks = trackedFiles().flatMap((path) =>
    blocksOf(path, readFileSync(path, "utf8")),
  );

  process.stdout.write(`${JSON.stringify(blocks, null, 1)}\n`);
}

function currentCounts() {
  const counts = {};

  for (const path of trackedFiles()) {
    const count = countComments(path, readFileSync(path, "utf8"));

    if (count > 0) {
      counts[path] = count;
    }
  }

  return counts;
}

function check() {
  const baseline = readBaseline();
  const counts = currentCounts();
  const problems = [];

  for (const [path, count] of Object.entries(counts)) {
    const allowed = baseline[path] ?? 0;

    if (oxlintLints(path)) {
      continue;
    }

    if (count > allowed) {
      problems.push(
        `${path}: ${count} comments, ${BASELINE_PATH} allows ${allowed}. Delete the ones you added.`,
      );
    }
  }

  for (const [path, allowed] of Object.entries(baseline)) {
    const count = counts[path] ?? 0;

    if (!existsSync(path) || (count < allowed && !oxlintLints(path))) {
      problems.push(
        `${path}: ${count} comments, ${BASELINE_PATH} allows ${allowed}. Run pnpm comments:ratchet.`,
      );
    }
  }

  if (problems.length > 0) {
    console.error(
      [
        "Comments are banned (see docs/adr/0001-no-code-comments.md).",
        ...problems,
      ].join("\n"),
    );
    process.exitCode = 1;
  }
}

function ratchet() {
  const baseline = readBaseline();
  const counts = currentCounts();
  const next = {};

  for (const [path, allowed] of Object.entries(baseline)) {
    const count = Math.min(counts[path] ?? 0, allowed);

    if (count > 0) {
      next[path] = count;
    }
  }

  writeFileSync(BASELINE_PATH, `${JSON.stringify(next, null, 2)}\n`);
  console.warn(
    `${BASELINE_PATH}: ${Object.values(next).reduce((a, b) => a + b, 0)} comments allowed in ${Object.keys(next).length} files.`,
  );
}

function seed() {
  writeFileSync(BASELINE_PATH, `${JSON.stringify(currentCounts(), null, 2)}\n`);
}

function removeRange(text, start, end) {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const lineEndIndex = text.indexOf("\n", end);
  const lineEnd = lineEndIndex === -1 ? text.length : lineEndIndex;
  const before = text.slice(lineStart, start);
  const after = text.slice(end, lineEnd);
  const jsxBefore = /\{\s*$/.exec(before);
  const jsxAfter = /^\s*\}/.exec(after);

  if (jsxBefore && jsxAfter) {
    return removeRange(
      text,
      lineStart + jsxBefore.index,
      end + jsxAfter[0].length,
    );
  }

  if (/^\s*$/.test(before) && /^\s*$/.test(after)) {
    return (
      text.slice(0, lineStart) +
      text.slice(lineEnd === text.length ? lineEnd : lineEnd + 1)
    );
  }

  return (
    text.slice(
      0,
      /^\s*$/.test(after)
        ? start - (/\s*$/.exec(before)?.[0].length ?? 0)
        : start,
    ) + text.slice(end)
  );
}

function strip(verdictsPath) {
  const ids = new Set(
    JSON.parse(readFileSync(verdictsPath, "utf8"))
      .filter((verdict) => verdict.delete)
      .map((verdict) => verdict.id),
  );
  const byFile = new Map();

  for (const path of trackedFiles()) {
    const text = readFileSync(path, "utf8");
    const ranges = blocksOf(path, text)
      .filter((block) => ids.has(block.id) && !block.directive)
      .flatMap((block) => block.ranges);

    if (ranges.length > 0) {
      byFile.set(path, { text, ranges });
    }
  }

  for (const [path, { text, ranges }] of byFile) {
    let next = text;

    for (const [start, end] of ranges.toSorted(([a], [b]) => b - a)) {
      next = removeRange(next, start, end);
    }

    writeFileSync(path, next);
  }

  console.warn(
    `Stripped ${[...byFile.values()].reduce((a, file) => a + file.ranges.length, 0)} comments from ${byFile.size} files.`,
  );
}

function withoutComments(path, text) {
  if (oxlintLints(path)) {
    return ts
      .transpileModule(text, {
        fileName: path,
        compilerOptions: {
          removeComments: true,
          jsx: ts.JsxEmit.Preserve,
          target: ts.ScriptTarget.ESNext,
          verbatimModuleSyntax: true,
        },
      })
      .outputText.replaceAll(/\s+/g, "");
  }

  let stripped = text;

  for (const comment of findComments(path, text).toReversed()) {
    if (!comment.directive) {
      stripped = stripped.slice(0, comment.start) + stripped.slice(comment.end);
    }
  }

  return stripped.replaceAll(/\s+/g, "");
}

function verify(ref = "main") {
  const changed = execFileSync(
    "git",
    ["diff", "--name-only", "--diff-filter=M", ref],
    { encoding: "utf8" },
  )
    .split("\n")
    .filter((path) => path !== "" && trackedFiles().includes(path));
  const broken = changed.filter((path) => {
    const before = execFileSync("git", ["show", `${ref}:${path}`], {
      encoding: "utf8",
    });

    return (
      withoutComments(path, before) !==
      withoutComments(path, readFileSync(path, "utf8"))
    );
  });

  if (broken.length > 0) {
    console.error(`Changed more than comments:\n${broken.join("\n")}`);
    process.exitCode = 1;
  } else {
    console.warn(
      `${changed.length} changed files differ from ${ref} only in comments and whitespace.`,
    );
  }
}

const commands = { inventory, check, ratchet, seed, strip, verify };
const [command, ...args] = process.argv.slice(2);

if (!(command in commands)) {
  console.error(
    `Usage: node scripts/comments.mjs <${Object.keys(commands).join("|")}> [verdicts.json]`,
  );
  process.exit(1);
}

commands[command](...args);
