#!/usr/bin/env node

import { spawn } from "node:child_process";
import { constants } from "node:os";
import { needsTurn, takeTurn } from "./lib/browser-turn.mjs";

const WHOLE = "--whole-suite";
const given = process.argv.slice(2);
const args = given.filter((arg) => arg !== WHOLE);

const release = needsTurn({ whole: given.includes(WHOLE), args })
  ? await takeTurn({ label: `${process.cwd()} (process ${process.pid})` })
  : () => {};

const run = spawn("pnpm", ["exec", "playwright", "test", ...args], {
  stdio: "inherit",
});

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => run.kill(signal));
}

run.on("error", (error) => {
  release();
  throw error;
});
run.on("exit", (code, signal) => {
  release();
  process.exit(code ?? 128 + (constants.signals[signal] ?? 1));
});
