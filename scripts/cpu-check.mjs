#!/usr/bin/env node

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import {
  CHECK_HEADER,
  judgePath,
  parseTailEvents,
  pathsToRemeasure,
  verdict,
} from "./lib/cpu-stats.mjs";

const attachMs = 6000;
const tag = randomUUID();
const drainMs = 6000;

const { values } = parseArgs({
  options: {
    url: { type: "string" },
    worker: { type: "string" },
    paths: { type: "string" },
    requests: { type: "string", default: "30" },
    warmup: { type: "string", default: "5" },
    "budget-ms": { type: "string", default: "10" },
    "min-samples": { type: "string", default: "10" },
    "interval-ms": { type: "string", default: "1000" },
    rounds: { type: "string", default: "2" },
    "pause-ms": { type: "string", default: "30000" },
  },
});

function fail(reason, code) {
  console.error(reason);
  process.exit(code);
}

function toNumber(name, raw) {
  const value = Number(raw);

  if (!Number.isFinite(value) || value < 0) {
    fail(`--${name} must be a non-negative number, got "${raw}".`, 2);
  }

  return value;
}

if (!values.url || !values.worker || !values.paths) {
  fail(
    "Usage: node scripts/cpu-check.mjs --url <base> --worker <name> --paths <comma list> [--requests 30] [--warmup 5] [--budget-ms 10] [--min-samples 10] [--interval-ms 1000] [--rounds 2] [--pause-ms 30000]",
    2,
  );
}

const base = values.url.replace(/\/+$/, "");
const worker = values.worker;
const paths = values.paths
  .split(",")
  .map((path) => path.trim())
  .filter((path) => path.length > 0);
const requests = toNumber("requests", values.requests);
const warmup = toNumber("warmup", values.warmup);
const budgetMs = toNumber("budget-ms", values["budget-ms"]);
const minSamples = toNumber("min-samples", values["min-samples"]);
const intervalMs = toNumber("interval-ms", values["interval-ms"]);
const rounds = Math.max(1, Math.floor(toNumber("rounds", values.rounds)));
const pauseMs = toNumber("pause-ms", values["pause-ms"]);
const limits = { budgetMs, minSamples };

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function hit(path) {
  try {
    const response = await fetch(`${base}${path}`, {
      headers: { "cache-control": "no-cache", [CHECK_HEADER]: tag },
    });

    await response.arrayBuffer();
  } catch (error) {
    console.warn(`Request to ${path} failed: ${String(error)}`);
  }
}

async function hitEach(targets, count) {
  for (const path of targets) {
    for (let i = 0; i < count; i += 1) {
      await hit(path);
      await sleep(intervalMs);
    }
  }
}

let output = "";
let errors = "";
let exited = false;

const tail = spawn(
  "pnpm",
  [
    "exec",
    "wrangler",
    "tail",
    worker,
    "--format",
    "json",
    "--header",
    `${CHECK_HEADER}:${tag}`,
  ],
  {
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  },
);

function stopTail(signal) {
  if (tail.pid === undefined) {
    return;
  }

  try {
    process.kill(-tail.pid, signal);
  } catch {}
}

tail.stdout.setEncoding("utf8");
tail.stderr.setEncoding("utf8");
tail.stdout.on("data", (chunk) => {
  output += chunk;
});
tail.stderr.on("data", (chunk) => {
  errors += chunk;
});

const tailClosed = new Promise((resolve) => {
  tail.on("close", () => {
    exited = true;
    resolve(undefined);
  });
});

tail.on("error", (error) => {
  fail(`Could not start wrangler tail: ${String(error)}`, 2);
});

await sleep(attachMs);

if (exited) {
  fail(
    `wrangler tail stopped before any request was sent.\n${errors.trim()}`,
    2,
  );
}

console.log(`Warming up: ${warmup} request(s) per path.`);
await hitEach(paths, warmup);

function printRound(round, rows) {
  console.log("");
  console.log(
    `Round ${round} of at most ${rounds}: CPU time per request (budget: 90th percentile at most ${budgetMs} ms)`,
  );
  console.log("");
  console.log(
    "| Path | Samples | Median | 90th percentile | Slowest | Result |",
  );
  console.log(
    "| ---- | ------: | -----: | --------------: | ------: | ------ |",
  );

  for (const { path, stats, result } of rows) {
    console.log(
      `| \`${path}\` | ${stats.count} | ${stats.median} ms | ${stats.p90} ms | ${stats.max} ms | ${result} |`,
    );
  }

  console.log("");

  for (const { path, series, colos } of rows) {
    const where = colos.length > 0 ? ` (colo ${colos.join(", ")})` : "";

    console.log(
      `\`${path}\` in the order served, ms${where}: ${series.join(" ")}`,
    );
  }
}

const measured = [];
let pending = paths;

for (let round = 1; round <= rounds && pending.length > 0; round += 1) {
  if (round > 1) {
    console.log("");
    console.log(
      `Over budget: re-measuring ${pending.join(", ")} after ${pauseMs / 1000} s.`,
    );
    await sleep(pauseMs);
  }

  const from = output.length;

  console.log(
    `Measuring: ${requests} request(s) per path, one at a time, ${intervalMs} ms apart.`,
  );
  await hitEach(pending, requests);
  await sleep(drainMs);

  const events = parseTailEvents(output.slice(from), { tag });
  const rows = pending.map((path) => judgePath(path, events, limits));

  printRound(round, rows);
  measured.push(rows);
  pending = pathsToRemeasure(rows);
}

stopTail("SIGINT");
await Promise.race([tailClosed, sleep(5000)]);

if (!exited) {
  stopTail("SIGKILL");
}

console.log("");

const result = verdict(measured, limits);

if (result.code === 2 && errors.trim()) {
  fail(`${result.message}\nwrangler tail said:\n${errors.trim()}`, 2);
}

if (result.code !== 0) {
  fail(result.message, result.code);
}

console.log(result.message);
