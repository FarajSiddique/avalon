#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { durationsFromLogs, listedTests, testKey } from "./lib/e2e-shards.mjs";

const runIds = process.argv.slice(2);

if (runIds.length === 0) {
  console.error("usage: pnpm e2e:durations <ci run id>...");
  process.exit(1);
}

function gh(args) {
  return execFileSync("gh", args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function e2eJobIds(runId) {
  const { jobs } = JSON.parse(gh(["run", "view", runId, "--json", "jobs"]));

  return jobs
    .filter((job) => /^e2e \(\d+\)$/.test(job.name))
    .map((job) => String(job.databaseId));
}

const logs = runIds
  .flatMap(e2eJobIds)
  .map((jobId) =>
    gh([
      "api",
      "--allow-escape-sequences",
      `repos/{owner}/{repo}/actions/jobs/${jobId}/logs`,
    ]),
  );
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
const current = new Set(
  listedTests(report).map((test) => testKey(test.file, test.titles)),
);
const measured = durationsFromLogs(logs);
const kept = Object.fromEntries(
  Object.entries(measured).filter(([key]) => current.has(key)),
);

writeFileSync(
  new URL("../e2e/durations.json", import.meta.url),
  `${JSON.stringify(kept, null, 2)}\n`,
);
process.stdout.write(
  `${Object.keys(kept).length} of ${current.size} tests measured\n`,
);
