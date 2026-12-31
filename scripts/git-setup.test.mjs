import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";

const setup = fileURLToPath(new URL("git-setup.sh", import.meta.url));
let dir;
let origin;
let clone;

const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
);
const run = (cwd, command, ...args) =>
  execFileSync(command, args, { cwd, env, encoding: "utf8", stdio: "pipe" });
const branches = () =>
  run(
    clone,
    "git",
    "for-each-ref",
    "--format=%(refname:lstrip=3)",
    "refs/remotes/origin",
  );

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "git-setup-"));
  origin = join(dir, "origin");
  clone = join(dir, "clone");
  run(dir, "git", "init", "-q", "-b", "main", origin);
  run(
    origin,
    "git",
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@example.com",
    "commit",
    "-q",
    "--allow-empty",
    "-m",
    "first",
  );
  run(dir, "git", "clone", "-q", origin, clone);
  run(origin, "git", "branch", "ci-evidence");
  run(origin, "git", "branch", "feature");
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("a plain fetch gets new branches but not the CI pictures", () => {
  run(clone, "sh", setup);
  run(clone, "sh", setup);
  run(clone, "git", "fetch", "-q");

  expect(branches()).toContain("feature");
  expect(branches()).not.toContain("ci-evidence");
  expect(
    run(clone, "git", "config", "--get-all", "remote.origin.fetch")
      .trim()
      .split("\n"),
  ).toEqual(["+refs/heads/*:refs/remotes/origin/*", "^refs/heads/ci-evidence"]);
});

test("the pictures can still be fetched by name", () => {
  run(clone, "sh", setup);
  run(clone, "git", "fetch", "-q", "origin", "ci-evidence");

  expect(run(clone, "git", "rev-parse", "FETCH_HEAD")).toBe(
    run(origin, "git", "rev-parse", "ci-evidence"),
  );
});

test("a copy inside another repo leaves that repo's settings alone", () => {
  const nested = join(clone, "vendor", "avalon");
  const settings = () => run(clone, "git", "config", "--local", "--list");
  const before = settings();

  mkdirSync(nested, { recursive: true });
  run(nested, "sh", setup);

  expect(settings()).toBe(before);
});

test("a linked worktree gets the rule", () => {
  const worktree = join(dir, "worktree");

  run(clone, "git", "worktree", "add", "-q", "--detach", worktree);
  run(worktree, "sh", setup);
  run(worktree, "git", "fetch", "-q");

  expect(branches()).toContain("feature");
  expect(branches()).not.toContain("ci-evidence");
});
