import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import ts from "typescript";

export const BASELINE_PATH = "comments-baseline.json";

const SCRIPT_EXTENSIONS = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const JSONC_EXTENSIONS = /\.jsonc$/;
const CSS_EXTENSIONS = /\.css$/;
const HASH_FILES =
  /(\.(ya?ml|sh)|^\.githooks\/[^/]+|(^|\/)\.gitignore|(^|\/)\.prettierignore|(^|\/)\.npmrc)$/;
const GENERATED = new Set(["src/routeTree.gen.ts", "pnpm-lock.yaml"]);

const DIRECTIVES = [
  /^\/\/\/\s*<reference\b/,
  /\b(oxlint|eslint)-(disable|enable)\b/,
  /@ts-(expect-error|ignore|nocheck|check)\b/,
  /[@#]__(PURE|NO_SIDE_EFFECTS)__/,
  /@vite-ignore\b/,
  /@vitest-environment\b/,
  /\bprettier-ignore\b/,
  /@jsxImportSource\b/,
  /\b(istanbul|c8|v8) ignore\b/,
  /\bshellcheck\s/,
  /\byaml-language-server:/,
  /^\/\*\s*(glsl|html|css|sql|graphql)\s*\*\/$/,
];

export function isDirective(text) {
  return DIRECTIVES.some((pattern) => pattern.test(text.trim()));
}

export function oxlintLints(path) {
  return SCRIPT_EXTENSIONS.test(path);
}

export function commentable(path) {
  if (GENERATED.has(path)) {
    return false;
  }

  return (
    SCRIPT_EXTENSIONS.test(path) ||
    JSONC_EXTENSIONS.test(path) ||
    CSS_EXTENSIONS.test(path) ||
    HASH_FILES.test(path)
  );
}

export function trackedFiles() {
  return execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard"],
    {
      encoding: "utf8",
    },
  )
    .split("\n")
    .filter((path) => path !== "" && commentable(path));
}

function lineStarts(text) {
  const starts = [0];

  for (let index = 0; index < text.length; index++) {
    if (text[index] === "\n") {
      starts.push(index + 1);
    }
  }

  return starts;
}

function lineAt(starts, offset) {
  let low = 0;
  let high = starts.length - 1;

  while (low < high) {
    const middle = Math.ceil((low + high) / 2);

    if (starts[middle] <= offset) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }

  return low + 1;
}

function scriptKind(path) {
  if (JSONC_EXTENSIONS.test(path)) {
    return ts.ScriptKind.JSON;
  }

  if (/\.(tsx|jsx)$/.test(path)) {
    return ts.ScriptKind.TSX;
  }

  if (/\.(js|mjs|cjs)$/.test(path)) {
    return ts.ScriptKind.JS;
  }

  return ts.ScriptKind.TS;
}

function scriptRanges(path, text) {
  const source = ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    false,
    scriptKind(path),
  );
  const seen = new Map();

  const collect = (ranges) => {
    for (const range of ranges ?? []) {
      seen.set(range.pos, range.end);
    }
  };

  const visit = (node) => {
    if (node.kind !== ts.SyntaxKind.JsxText) {
      collect(ts.getLeadingCommentRanges(text, node.pos));
    }

    collect(ts.getTrailingCommentRanges(text, node.end));

    for (const child of node.getChildren(source)) {
      visit(child);
    }
  };

  visit(source);

  return [...seen.entries()].filter(([start]) => !text.startsWith("#!", start));
}

function cssRanges(text) {
  const ranges = [];
  let index = 0;

  while (index < text.length) {
    const char = text[index];

    if (char === '"' || char === "'") {
      const close = text.indexOf(char, index + 1);

      index = close === -1 ? text.length : close + 1;
    } else if (text.startsWith("/*", index)) {
      const close = text.indexOf("*/", index + 2);
      const end = close === -1 ? text.length : close + 2;

      ranges.push([index, end]);
      index = end;
    } else {
      index++;
    }
  }

  return ranges;
}

function hashRanges(text) {
  const ranges = [];

  for (const match of text.matchAll(/^[ \t]*#(?!!).*$/gm)) {
    const offset = match[0].indexOf("#");

    ranges.push([match.index + offset, match.index + match[0].length]);
  }

  return ranges;
}

export function findComments(path, text) {
  let ranges;

  if (CSS_EXTENSIONS.test(path)) {
    ranges = cssRanges(text);
  } else if (HASH_FILES.test(path)) {
    ranges = hashRanges(text);
  } else {
    ranges = scriptRanges(path, text);
  }

  const starts = lineStarts(text);

  return ranges
    .toSorted(([a], [b]) => a - b)
    .map(([start, end]) => {
      const body = text.slice(start, end);

      return {
        start,
        end,
        line: lineAt(starts, start),
        endLine: lineAt(starts, end - 1),
        text: body,
        directive: isDirective(body),
      };
    });
}

export function countComments(path, text) {
  return findComments(path, text).filter((comment) => !comment.directive)
    .length;
}

export function readBaseline() {
  try {
    return JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
  } catch {
    return {};
  }
}
