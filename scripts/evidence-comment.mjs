#!/usr/bin/env node

import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const COMMENT_BUDGET = 120_000;

const SECTION = "\n#### ";

export function sizeOf(text) {
  return Buffer.byteLength(text, "utf8");
}

function splitBody(body, direct) {
  const [head = "", ...rest] = body.split(SECTION);
  const groups = [];

  for (const text of rest) {
    const caption = text.split("\n", 1)[0] ?? "";
    const name = caption.split(" · ")[0] ?? caption;
    const last = groups.at(-1);
    const section = {
      text: `${SECTION}${text}`,
      direct: direct.has(caption.replace(" · ", "--")),
    };

    if (last?.name === name) {
      last.sections.push(section);
    } else {
      groups.push({ name, sections: [section] });
    }
  }

  return { head, groups };
}

function plural(count) {
  return count === 1 ? "1 screen" : `${count} screens`;
}

function linkFor(group, hidden, folder) {
  const which =
    hidden === group.sections.length
      ? plural(hidden)
      : `${hidden} more ${hidden === 1 ? "screen" : "screens"}`;

  return `${SECTION}${group.name}: ${which} linked\n\nToo long to show in this comment. Open [the run's folder](${folder}) and look for the files that start with \`${group.name}--\`.\n`;
}

function noteFor(shown, total, budget) {
  return `**${shown} of ${total} screens are shown, this pull request's own screens first. The other ${total - shown} are linked by group, to keep this comment under ${budget.toLocaleString("en")} bytes.**\n\n`;
}

function render(head, groups, shown, folder, budget) {
  const total = groups.reduce((sum, g) => sum + g.sections.length, 0);
  const title = head.indexOf("\n\n");
  const top =
    shown.size === total || title < 0
      ? head
      : `${head.slice(0, title + 2)}${noteFor(shown.size, total, budget)}${head.slice(title + 2)}`;

  return (
    top +
    groups
      .map((group) => {
        const visible = group.sections.filter((s) => shown.has(s));
        const hidden = group.sections.length - visible.length;
        const text = visible.map((s) => s.text).join("");

        return hidden === 0 ? text : text + linkFor(group, hidden, folder);
      })
      .join("")
  );
}

export function fitComment(
  body,
  { folder, budget = COMMENT_BUDGET, direct = [] },
) {
  const { head, groups } = splitBody(body, new Set(direct));
  const whole = groups.map((g) => g.sections.length);

  if (sizeOf(body) <= budget) {
    return { text: body, shown: whole, linked: groups.map(() => 0) };
  }

  const shown = new Set();
  const fits = () =>
    sizeOf(render(head, groups, shown, folder, budget)) <= budget;

  if (!fits()) {
    throw new Error(
      `The evidence summary alone is over ${budget} bytes, even with every screen linked`,
    );
  }

  const fillInTurn = (wanted) => {
    const queues = groups.map((g) => g.sections.filter(wanted));
    let added = true;

    while (added) {
      added = false;

      for (const queue of queues) {
        const next = queue[0];

        if (next) {
          shown.add(next);

          if (fits()) {
            queue.shift();
            added = true;
          } else {
            shown.delete(next);
            queue.length = 0;
          }
        }
      }
    }
  };

  fillInTurn((s) => s.direct);
  fillInTurn((s) => !s.direct);
  const counts = groups.map(
    (g) => g.sections.filter((s) => shown.has(s)).length,
  );

  return {
    text: render(head, groups, shown, folder, budget),
    shown: counts,
    linked: counts.map((n, at) => whole[at] - n),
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
  const list = argv.includes("--direct") ? option(argv, "direct") : null;
  const direct =
    list && existsSync(list)
      ? readFileSync(list, "utf8").split("\n").filter(Boolean)
      : [];
  const fitted = fitComment(body, { folder: option(argv, "folder"), direct });
  const shown = fitted.shown.reduce((sum, n) => sum + n, 0);
  const linked = fitted.linked.reduce((sum, n) => sum + n, 0);

  writeFileSync(option(argv, "out"), fitted.text);
  console.log(
    `Evidence comment: ${sizeOf(fitted.text)} bytes from a ${sizeOf(body)} byte body. ${shown} screens shown, ${linked} linked.`,
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  main(process.argv.slice(2));
}
