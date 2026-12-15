#!/usr/bin/env node

import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const COMMENT_LIMIT = 65_536;

const SECTION = "\n#### ";

function splitBody(body) {
  const [head = "", ...rest] = body.split(SECTION);
  const groups = [];

  for (const text of rest) {
    const caption = text.split("\n", 1)[0] ?? "";
    const name = caption.split(" · ")[0] ?? caption;
    const last = groups.at(-1);
    const section = `${SECTION}${text}`;

    if (last?.name === name) {
      last.sections.push(section);
    } else {
      groups.push({ name, sections: [section] });
    }
  }

  return { head, groups };
}

function linkFor(group, folder) {
  const count = group.sections.length;
  const screens = count === 1 ? "1 screen" : `${count} screens`;

  return `${SECTION}${group.name}: ${screens}, linked\n\nToo long to show in this comment. Open [the run's folder](${folder}) and look for the files that start with \`${group.name}--\`.\n`;
}

function noteFor(shown, linked, limit) {
  return `**${shown} of ${shown + linked} groups are shown in full. ${linked} ${linked === 1 ? "is" : "are"} linked in place instead, to keep this comment under the ${limit.toLocaleString("en")} character limit for a comment.**\n\n`;
}

function render(head, groups, shown, folder, limit) {
  const linked = groups.length - shown.size;
  const title = head.indexOf("\n\n");
  const top =
    linked === 0 || title < 0
      ? head
      : `${head.slice(0, title + 2)}${noteFor(shown.size, linked, limit)}${head.slice(title + 2)}`;

  return (
    top +
    groups
      .map((group) =>
        shown.has(group) ? group.sections.join("") : linkFor(group, folder),
      )
      .join("")
  );
}

export function fitComment(body, { folder, limit = COMMENT_LIMIT }) {
  if (body.length <= limit) {
    return { text: body, shown: [], linked: [] };
  }

  const { head, groups } = splitBody(body);
  const shown = new Set();

  if (render(head, groups, shown, folder, limit).length > limit) {
    throw new Error(
      `The evidence summary alone is over ${limit} characters, even with every group linked`,
    );
  }

  for (const group of groups) {
    shown.add(group);

    if (render(head, groups, shown, folder, limit).length > limit) {
      shown.delete(group);
    }
  }

  return {
    text: render(head, groups, shown, folder, limit),
    shown: groups.filter((g) => shown.has(g)).map((g) => g.name),
    linked: groups.filter((g) => !shown.has(g)).map((g) => g.name),
  };
}

function option(argv, name) {
  const at = argv.indexOf(`--${name}`);
  const value = at >= 0 ? argv[at + 1] : undefined;

  if (value === undefined) {
    throw new Error(`--${name} is required`);
  }

  return value;
}

function main(argv) {
  const body = readFileSync(option(argv, "body"), "utf8");
  const fitted = fitComment(body, { folder: option(argv, "folder") });

  writeFileSync(option(argv, "out"), fitted.text);
  console.log(
    `Evidence comment: ${fitted.text.length} characters from a ${body.length} character body.` +
      (fitted.linked.length > 0
        ? ` Shown: ${fitted.shown.join(", ")}. Linked: ${fitted.linked.join(", ")}.`
        : " Every group is shown."),
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  main(process.argv.slice(2));
}
