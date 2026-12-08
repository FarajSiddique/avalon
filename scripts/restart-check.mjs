#!/usr/bin/env node

import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";
import { HOST_AWAY_MS } from "../src/shared/constants.ts";
import { SEAT_KEY_PREFIX } from "../src/client/storage-keys.ts";
import { openSeat, playToReset } from "./lib/play-to-reset.mjs";

const port = Number.parseInt(process.env.PORT ?? "3110", 10);
const base = `http://localhost:${port}`;

async function startServer() {
  const child = spawn(
    "pnpm",
    ["exec", "vite", "preview", "--port", String(port), "--strictPort"],
    { stdio: "ignore", detached: true },
  );

  for (let i = 0; i < 150; i += 1) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) {
        return child;
      }
    } catch {}

    await new Promise((resolve) => {
      setTimeout(resolve, 200);
    });
  }

  throw new Error("The server did not start. Run `pnpm build` first.");
}

function stopServer(child) {
  return new Promise((resolve) => {
    child.on("exit", resolve);
    process.kill(-child.pid, "SIGTERM");
  });
}

const sleep = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const HELD_DOWN_MS = 20_000;

function check(condition, message) {
  if (!condition) {
    throw new Error(`Restart check failed: ${message}`);
  }
}

check(
  HOST_AWAY_MS - HELD_DOWN_MS >= 30_000,
  `HELD_DOWN_MS (${HELD_DOWN_MS}) is too close to HOST_AWAY_MS (${HOST_AWAY_MS})`,
);

const names = (page) => page.getByTestId("player").allTextContents();
const online = (page, value) =>
  page
    .locator(`[data-testid="connection"][data-online="${value}"]`)
    .waitFor({ timeout: 20_000 });

let server = await startServer();
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const onStage = (page) =>
  page.locator("[data-stage-host][data-stage]").waitFor({ timeout: 60_000 });

try {
  const motion = { reducedMotion: "reduce" };
  const host = await (await browser.newContext(motion)).newPage();
  const guest = await (await browser.newContext(motion)).newPage();

  await host.goto(base);
  await onStage(host);
  await host.getByRole("textbox", { name: "Your name" }).fill("Wren");
  await host.getByRole("button", { name: "Create a room" }).click();
  await host.getByTestId("room-code").waitFor();
  const code = await host.getByTestId("room-code").innerText();

  await guest.goto(`${base}/room/${code}`);
  await onStage(guest);
  await guest.getByRole("textbox", { name: "Your name" }).fill("Ansel");
  await guest.getByRole("button", { name: "Join room" }).click();
  await host.getByTestId("player").nth(1).waitFor();
  console.log(`Room ${code}: two players seated.`);

  await playToReset(base, code, [host, guest]);

  for (const page of [host, guest]) {
    try {
      await page.waitForFunction(
        () => document.querySelectorAll('[data-testid="player"]').length === 2,
        null,
        { timeout: 20_000 },
      );
    } catch {
      check(
        false,
        `the lobby shows ${(await names(page)).length} seats, not 2`,
      );
    }
  }

  console.log("Five played a game to game over; the host reset; three left.");

  const tag = host.locator("[data-tag]", { hasText: "Ansel" });
  const lookBefore = await tag.getAttribute("data-look", { timeout: 60_000 });
  const cloakBefore = lookBefore?.split("/")[2];
  const cloak = ["rose", "moss"].find((c) => c !== cloakBefore);

  await guest.getByRole("button", { name: "I'm ready" }).click();
  await guest.getByRole("button", { name: /^Your look/ }).click();
  await guest
    .getByRole("dialog", { name: "Your look" })
    .locator(`[data-look="cloak:${cloak}"]`)
    .click();
  await guest.getByRole("button", { name: "Done" }).click();
  await host
    .locator(`[data-tag][data-look*="/${cloak}/"]`, { hasText: "Ansel" })
    .waitFor({ timeout: 20_000 });
  await host
    .getByRole("status", { name: "Before the game starts" })
    .filter({ hasNotText: "Ansel" })
    .waitFor({ timeout: 20_000 });
  console.log(`The guest is ready and wears a ${cloak} cloak.`);

  await stopServer(server);
  await online(host, false);
  await online(guest, false);
  console.log("Server stopped. Both pages show that they are reconnecting.");

  server = await startServer();
  console.log("Server started again as a new process.");
  await online(host, true);
  await online(guest, true);
  await host
    .locator('[data-testid="player"][data-connected="true"]')
    .nth(1)
    .waitFor({ timeout: 10_000 });

  const hostSees = await names(host);
  const guestSees = await names(guest);

  check(hostSees.length === 2, `host sees ${hostSees.length} players`);
  check(hostSees[0]?.includes("Wren (you)"), "host lost their seat");
  check(hostSees[0]?.includes("Host"), "host lost the host role");
  check(guestSees[1]?.includes("Ansel (you)"), "guest lost their seat");
  console.log("Both players are back in their seats without a reload. OK.");

  const blockers = await host
    .getByRole("status", { name: "Before the game starts" })
    .innerText();
  const lookAfter = await tag.getAttribute("data-look");

  check(!blockers.includes("Ansel"), "the guest lost their ready");
  check(
    lookAfter?.split("/")[2] === cloak,
    `the guest's look is ${lookAfter}, not the ${cloak} cloak`,
  );
  console.log("The guest is still ready, in the same look. OK.");

  const roomWatcher = await openSeat(base, code);

  await roomWatcher.request("room:resume", {
    token: await guest.evaluate(
      (key) => window.localStorage.getItem(key),
      `${SEAT_KEY_PREFIX}${code}`,
    ),
  });
  const hostRowInRoomView = () =>
    roomWatcher.view?.players.find((p) => p.id !== roomWatcher.view.you.id);
  const hostLeftAt = Date.now();

  await host.context().close();

  while (hostRowInRoomView()?.connected !== false) {
    check(
      Date.now() - hostLeftAt < HELD_DOWN_MS,
      `the room still shows the host connected ${HELD_DOWN_MS / 1000} s after they left`,
    );
    await sleep(50);
  }

  const hostAwayAfterMs = Date.now() - hostLeftAt;

  check(
    hostAwayAfterMs < HELD_DOWN_MS,
    `the room marked the host away only ${hostAwayAfterMs} ms after they left`,
  );
  console.log("The host closed their page. The room marks them away.");

  await stopServer(server);
  roomWatcher.socket.close();
  await sleep(Math.max(0, HELD_DOWN_MS - (Date.now() - hostLeftAt)));
  server = await startServer();
  const restartedAt = Date.now();

  console.log(
    `Server restarted ${Math.round((restartedAt - hostLeftAt) / 1000)} s after the host left.`,
  );
  await online(guest, true);
  await guest
    .getByTestId("player")
    .filter({ hasText: "Ansel (you)" })
    .filter({ hasText: "Host" })
    .waitFor({ timeout: HOST_AWAY_MS - HELD_DOWN_MS + 10_000 });

  const handedAt = Date.now();
  const rows = await names(guest);

  check(
    handedAt - hostLeftAt >= HOST_AWAY_MS - 1000,
    `the host role passed after only ${handedAt - hostLeftAt} ms`,
  );
  check(
    handedAt - restartedAt < HOST_AWAY_MS - 5000,
    "the hand-over clock restarted with the server",
  );
  check(!rows[0]?.includes("Host"), "the old host kept the host role");
  console.log(
    `The guest became host ${Math.round((handedAt - hostLeftAt) / 1000)} s after the host left, ${Math.round((handedAt - restartedAt) / 1000)} s after the restart. OK.`,
  );
} finally {
  await browser.close();
  await stopServer(server);
}
