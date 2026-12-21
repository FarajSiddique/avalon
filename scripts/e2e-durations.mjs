#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import {
  currentDurations,
  durationsFromRuns,
  listedTests,
} from "./lib/e2e-shards.mjs";

const runIds = process.argv.slice(2);

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (runIds.length === 0) {
  fail("usage: pnpm e2e:durations <ci run id>...");
}

function gh(args) {
  return execFileSync("gh", args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function e2eJobs(runId) {
  const { jobs } = JSON.parse(gh(["run", "view", runId, "--json", "jobs"]));

  return jobs.filter((job) => /^e2e \(\d+\)$/.test(job.name));
}

function runLogs(runId) {
  const jobs = e2eJobs(runId);

  if (jobs.length === 0) {
    fail(`run ${runId} has no e2e jobs`);
  }

  if (jobs.some((job) => job.conclusion !== "success")) {
    fail(`run ${runId} has an e2e job that did not pass; pick another run`);
  }

  return jobs.map((job) =>
    gh([
      "api",
      "--allow-escape-sequences",
      `repos/{owner}/{repo}/actions/jobs/${job.databaseId}/logs`,
    ]),
  );
}

const measured = durationsFromRuns(runIds.map(runLogs));
const report = JSON.parse(
  execFileSync(
    "pnpm",
    [
      "exec",
      "playwright",
      "test",
      "--project=e2e",
      "--list",
      "--reporter=json",
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  ),
);
const files = listedTests(report).map((test) => test.file);
let kept;

try {
  kept = currentDurations(measured, files);
} catch (error) {
  fail(`${error.message}; e2e/durations.json is unchanged`);
}

writeFileSync(
  new URL("../e2e/durations.json", import.meta.url),
  `${JSON.stringify(kept, null, 2)}\n`,
);
process.stdout.write(
  `${Object.keys(kept).length} of ${new Set(files).size} files measured\n`,
);
