import { createServer } from "node:net";
import { expect, test } from "vitest";
import { needsTurn, takeTurn } from "./browser-turn.mjs";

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
