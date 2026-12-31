#!/usr/bin/env node

import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  fileFilter,
  listedTests,
  parseArgs,
  parseShard,
  planProblems,
  planShards,
  selectionProblems,
} from "./lib/e2e-shards.mjs";

const [shardArg, ...rest] = process.argv.slice(2);
const { current, total } = parseShard(shardArg);
const { list, allowEmpty, forwarded } = parseArgs(rest);
const playwright = ["exec", "playwright", "test", "--project=e2e"];

function listReport(args) {
  return JSON.parse(
    execFileSync(
      "pnpm",
      [...playwright, ...args, "--list", "--reporter=json"],
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    ),
  );
}

function fail(message) {
  console.error(`e2e shard ${current}/${total}: ${message}`);
  process.exit(1);
}

const full = listReport([]);
const tests = listedTests(full);
const durations = JSON.parse(
  readFileSync(new URL("../e2e/durations.json", import.meta.url), "utf8"),
);
const shards = planShards(tests, durations, total);
const planned = planProblems(tests, shards);

if (planned.length) {
  fail(`the plan is wrong:\n${planned.join("\n")}`);
}

const shard = shards[current - 1];

if (list) {
  for (const [
    index,
    { seconds, files, tests: shardTests },
  ] of shards.entries()) {
    const marker = index === current - 1 ? "*" : " ";

    process.stdout.write(
      `${marker} shard ${index + 1}/${total}: ${files.length} files, ${shardTests.length} tests, about ${Math.round(seconds)}s of test time\n`,
    );
  }

  for (const file of shard.files) {
    process.stdout.write(`${file}\n`);
  }

  process.exit(0);
}

if (shard.tests.length === 0) {
  if (allowEmpty) {
    process.stdout.write("this shard has no tests\n");
    process.exit(0);
  }

  fail("no tests planned (pass --allow-empty if that is expected)");
}

const runArgs = [
  ...forwarded,
  ...shard.files.map((file) => fileFilter(full.config.rootDir, file)),
];
const selected = selectionProblems(
  shard.tests,
  listedTests(listReport(runArgs)),
);

if (selected.length) {
  fail(`the files select other tests than planned:\n${selected.join("\n")}`);
}

const run = spawnSync(
  process.execPath,
  ["scripts/browser-turn.mjs", "--whole-suite", "--project=e2e", ...runArgs],
  { stdio: "inherit" },
);

process.exit(run.status ?? 1);
