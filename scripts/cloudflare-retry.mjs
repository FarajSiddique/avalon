#!/usr/bin/env node

import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { runWithRetry } from "./lib/cloudflare-retry.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    attempts: { type: "string", default: "3" },
    "pause-ms": { type: "string", default: "20000" },
  },
});

function fail(reason, code) {
  console.error(reason);
  process.exit(code);
}

const attempts = Number(values.attempts);
const pauseMs = Number(values["pause-ms"]);

if (
  positionals.length === 0 ||
  !Number.isInteger(attempts) ||
  attempts < 1 ||
  !Number.isFinite(pauseMs) ||
  pauseMs < 0
) {
  fail(
    "Usage: node scripts/cloudflare-retry.mjs [--attempts 3] [--pause-ms 20000] -- <command> [args...]",
    2,
  );
}

const [command, ...args] = positionals;

function run() {
  return new Promise((resolve) => {
    let output = "";
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });

    child.stdout.on("data", (chunk) => {
      output += chunk;
      process.stdout.write(chunk);
    });
    child.stderr.on("data", (chunk) => {
      output += chunk;
      process.stderr.write(chunk);
    });
    child.on("error", (error) => {
      resolve({ code: 1, output: `${output}${String(error)}` });
    });
    child.on("close", (code) => {
      resolve({ code: code ?? 1, output });
    });
  });
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

const result = await runWithRetry({
  run,
  attempts,
  pauseMs,
  sleep,
  log: (line) => {
    console.warn(line);
  },
});

if (result.code !== 0) {
  fail(result.reason, result.code);
}

if (result.retried) {
  console.warn(`Succeeded on attempt ${result.attempts} of ${attempts}.`);
}
