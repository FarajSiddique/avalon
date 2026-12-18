import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const SOURCE = /\.(ts|tsx|mjs|css)$/;
const UNIT_TEST = /\.test\.(ts|tsx|mjs)$/;
const CSS_COMMENT = /\/\*[\s\S]*?\*\//g;
const CSS_IMPORT =
  /@import\s+(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)|"([^"]*)"|'([^']*)')/g;
const EXTENSIONS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

function walk(root, dir) {
  return readdirSync(path.join(root, dir)).flatMap((name) => {
    const file = path.posix.join(dir, name);

    if (statSync(path.join(root, file)).isDirectory()) {
      return walk(root, file);
    }

    return SOURCE.test(file) && !UNIT_TEST.test(file) ? [file] : [];
  });
}

export function specifiersIn(file, source) {
  if (file.endsWith(".css")) {
    return [...source.replaceAll(CSS_COMMENT, "").matchAll(CSS_IMPORT)].map(
      (match) => match.slice(1).find((part) => part !== undefined) ?? "",
    );
  }

  return ts
    .preProcessFile(source, true, true)
    .importedFiles.map((imported) => imported.fileName);
}

function resolve(root, from, written) {
  const specifier = written.replace(/[?#].*$/, "");
  let base;

  if (specifier.startsWith("@/")) {
    base = path.posix.join("src", specifier.slice(2));
  } else if (specifier.startsWith(".")) {
    base = path.posix.join(path.posix.dirname(from), specifier);
  } else {
    return null;
  }

  for (const extension of EXTENSIONS) {
    const file = `${base}${extension}`;

    if (
      existsSync(path.join(root, file)) &&
      statSync(path.join(root, file)).isFile()
    ) {
      return file;
    }
  }

  return null;
}

export function importGraph(root = process.cwd(), dir = "src") {
  const graph = new Map();

  for (const file of walk(root, dir)) {
    const source = readFileSync(path.join(root, file), "utf8");
    const imports = new Set();

    for (const specifier of specifiersIn(file, source)) {
      const target = resolve(root, file, specifier);

      if (target) {
        imports.add(target);
      }
    }

    graph.set(file, imports);
  }

  return graph;
}

export function reachedFrom(graph, roots, skip = () => false) {
  const seen = new Set();
  const queue = [...roots];

  while (queue.length > 0) {
    const file = queue.pop();

    if (seen.has(file)) {
      continue;
    }

    seen.add(file);

    if (skip(file)) {
      continue;
    }

    for (const next of graph.get(file) ?? []) {
      queue.push(next);
    }
  }

  return seen;
}
