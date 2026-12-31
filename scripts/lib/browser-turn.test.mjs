import { createServer } from "node:net";
import { expect, test } from "vitest";
import { isFocused, needsTurn, takeTurn } from "./browser-turn.mjs";

async function freePort() {
  const server = createServer();

  await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();

  await new Promise((resolve) => {
    server.close(resolve);
  });

  return port;
}

test("a full suite takes a turn, a focused run and CI do not", () => {
  expect(needsTurn({ args: ["--project=e2e"] }, {})).toBe(true);
  expect(needsTurn({ args: ["--project=e2e", "--workers=2"] }, {})).toBe(true);
  expect(needsTurn({ args: ["--project=e2e", "e2e/end.e2e.ts:470"] }, {})).toBe(
    false,
  );
  expect(
    needsTurn({ args: ["--project=screenshots", "--grep", "@room"] }, {}),
  ).toBe(false);
  expect(needsTurn({ args: ["--project=e2e", "--list"] }, {})).toBe(false);
  expect(
    needsTurn({ whole: true, args: ["--project=e2e", "e2e/end.e2e.ts"] }, {}),
  ).toBe(true);
  expect(needsTurn({ whole: true, args: [] }, { CI: "true" })).toBe(false);
});

test("suites run one at a time and a waiting one hears who has the turn", async () => {
  const port = await freePort();
  const said = [];
  const say = (line) => said.push(line);
  let running = 0;
  let most = 0;

  await Promise.all(
    ["one", "two", "three", "four"].map(async (label) => {
      const release = await takeTurn({ label, port, say });

      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => {
        setTimeout(resolve, 40);
      });
      running -= 1;
      release();
    }),
  );

  expect(most).toBe(1);
  expect(said).toContain("browser suite: waiting for one");
});

test("a suite starts anyway when the wait is over or the port is not ours", async () => {
  const port = await freePort();
  const said = [];
  const say = (line) => said.push(line);
  const release = await takeTurn({ label: "slow", port, say });

  await takeTurn({ label: "late", port, say, limitMs: 100 });
  release();
  expect(said.at(-1)).toContain("starts without a turn");

  const other = createServer((socket) => socket.end("hello\n"));
  const otherPort = await freePort();

  await new Promise((resolve) => {
    other.listen(otherPort, "127.0.0.1", resolve);
  });
  await takeTurn({ label: "late", port: otherPort, say });
  other.close();
  expect(said.at(-1)).toContain("another program uses port");
});

test.each([
  [["--project=e2e", "end-game-button"], true],
  [["--project", "e2e", "--workers", "2", "end-game-button"], true],
  [["--workers", "2", "end-game-button"], true],
  [["-gone round"], true],
  [["--grep=one round"], true],
  [["--", "end"], true],
  [["--output", "review-results.e2e.ts"], false],
  [["--output=review-results.e2e.ts"], false],
  [["--grep-invert", "@smoke"], false],
  [["-G", "@smoke"], false],
  [["-j4", "--shuffle", "7", "-u", "all", "--headed", "-x"], false],
  [["--project", "e2e", "screenshots"], false],
])("%j is a focused run: %s", (args, focused) => {
  expect(isFocused(args)).toBe(focused);
});

test("a program that hangs up without a word is asked a few times only", async () => {
  let calls = 0;
  const silent = createServer((socket) => {
    calls += 1;
    socket.on("error", () => {});
    socket.end();
  });
  const port = await freePort();
  const said = [];

  await new Promise((resolve) => {
    silent.listen(port, "127.0.0.1", resolve);
  });
  await takeTurn({ label: "late", port, say: (line) => said.push(line) });
  silent.close();

  expect(calls).toBe(5);
  expect(said).toEqual([expect.stringContaining("another program uses port")]);
});
