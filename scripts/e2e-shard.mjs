#!/usr/bin/env node

import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  listedTests,
  parseShard,
  planShards,
  testListLine,
} from "./lib/e2e-shards.mjs";

const [shardArg, ...rest] = process.argv.slice(2);
const { current, total } = parseShard(shardArg);
const listOnly = rest.includes("--list");
const passThrough = rest.filter((arg) => arg !== "--list");
const playwright = ["exec", "playwright", "test", "--project=e2e"];

const report = JSON.parse(
  execFileSync("pnpm", [...playwright, "--list", "--reporter=json"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }),
);
const durations = JSON.parse(
  readFileSync(new URL("../e2e/durations.json", import.meta.url), "utf8"),
);
const shards = planShards(listedTests(report), durations, total);
const shard = shards[current - 1];

if (listOnly) {
  for (const [index, { seconds, tests }] of shards.entries()) {
    const marker = index === current - 1 ? "*" : " ";

    process.stdout.write(
      `${marker} shard ${index + 1}/${total}: ${tests.length} tests, about ${Math.round(seconds)}s of test time\n`,
    );
  }

  for (const test of shard.tests) {
    process.stdout.write(`${testListLine(test)}\n`);
  }

  process.exit(0);
}

const listFile = path.join(
  mkdtempSync(path.join(tmpdir(), "e2e-shard-")),
  `shard-${current}-of-${total}.txt`,
);

writeFileSync(listFile, `${shard.tests.map(testListLine).join("\n")}\n`);

const run = spawnSync(
  "pnpm",
  [...playwright, "--test-list", listFile, ...passThrough],
  { stdio: "inherit" },
);

process.exit(run.status ?? 1);
