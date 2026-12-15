#!/usr/bin/env node

import { parseArgs } from "node:util";
import { checkOnce, waitUntilReady } from "./lib/ready.mjs";

const { values } = parseArgs({
  options: {
    url: { type: "string" },
    "timeout-ms": { type: "string", default: "120000" },
    "interval-ms": { type: "string", default: "3000" },
    "request-timeout-ms": { type: "string", default: "10000" },
    passes: { type: "string", default: "2" },
    version: { type: "string", default: "" },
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

if (!values.url) {
  fail(
    "Usage: node scripts/wait-ready.mjs --url <base> [--timeout-ms 120000] [--interval-ms 3000] [--request-timeout-ms 10000] [--passes 2] [--version <worker version id>]",
    2,
  );
}

const base = values.url;
const requestTimeoutMs = toNumber(
  "request-timeout-ms",
  values["request-timeout-ms"],
);

function fetchUrl(url) {
  return fetch(url, {
    headers: { "cache-control": "no-cache" },
    signal: AbortSignal.timeout(requestTimeoutMs),
  });
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

const expectVersion = values.version === "" ? undefined : values.version;
const versionNote =
  expectVersion === undefined ? "" : ` naming version ${expectVersion}`;

console.log(
  `Waiting for ${base} to serve /, its scripts, stylesheets and the chunks they load, and /api/health${versionNote}.`,
);

const result = await waitUntilReady({
  check: () => checkOnce(fetchUrl, base, { expectVersion }),
  sleep,
  now: () => Date.now(),
  timeoutMs: toNumber("timeout-ms", values["timeout-ms"]),
  intervalMs: toNumber("interval-ms", values["interval-ms"]),
  passesNeeded: Math.max(1, Math.floor(toNumber("passes", values.passes))),
  log: (line) => {
    console.log(line);
  },
});

if (!result.ready) {
  fail(
    `${base} was not ready after ${result.attempts} attempt(s): ${result.failures.join("; ")}`,
    1,
  );
}

console.log(`${base} is ready.`);
