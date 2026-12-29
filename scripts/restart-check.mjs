#!/usr/bin/env node

import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";
import { HOST_AWAY_MS, REVEAL_GRACE_MS } from "../src/shared/constants.ts";
import { SEAT_KEY_PREFIX } from "../src/client/storage-keys.ts";
import { attachScreen, resumeScreen } from "./lib/big-screen.mjs";
import {
  msUntilView,
  must,
  openSeat,
  playToReset,
  viewWhere,
} from "./lib/play-to-reset.mjs";
import {
  TURN_TIMER_S,
  closeAll,
  playOneQuestCard,
  resumeAll,
  seatTable,
  seatTimedTable,
  voteAllButOne,
} from "./lib/timed-vote.mjs";
import { serverPort } from "./lib/worktree-port.ts";

const port = serverPort("restart");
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

async function tapToLobby(page) {
  const lobby = page.locator("[data-stage-host][data-stage='lobby']");
  const next = page
    .getByRole("button", { name: "Continue", exact: true })
    .or(page.getByRole("button", { name: "Skip", exact: true }))
    .or(page.getByRole("button", { name: "Back to lobby" }));

  for (let tap = 0; tap < 40; tap += 1) {
    await lobby.or(next).first().waitFor({ timeout: 20_000 });

    if (await lobby.isVisible()) {
      return;
    }

    await next
      .first()
      .click({ timeout: 5000 })
      .catch(() => {});
  }

  check(false, "the page never reached the lobby after the reset");
}

try {
  const motion = { reducedMotion: "reduce" };

  async function createRoomAs(name) {
    const page = await (await browser.newContext(motion)).newPage();

    await page.goto(base);
    await onStage(page);
    await page.getByRole("textbox", { name: "Your name" }).fill(name);
    await page.getByRole("button", { name: "Create a room" }).click();
    await page.getByTestId("room-code").waitFor();
    const created = await page.getByTestId("room-code").innerText();
    const token = await page.evaluate(
      (key) => window.localStorage.getItem(key),
      `${SEAT_KEY_PREFIX}${created}`,
    );

    await page.context().close();

    return { code: created, token };
  }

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
    await tapToLobby(page);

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

  const endedRoom = await createRoomAs("Isolde");
  const endedTable = await seatTable(
    base,
    endedRoom.code,
    endedRoom.token,
    null,
    ["Lamorak", "Dinadan", "Ragnell", "Owain"],
  );
  const [endedHost] = endedTable;

  await must(endedHost.seat, "room:end", null);
  await viewWhere(endedHost.seat, (view) => view.stage === "lobby");
  closeAll(endedTable);
  console.log(
    `Room ${endedRoom.code}: five seats in a game that the host ended early.`,
  );

  const screenRoom = await createRoomAs("Gwen");
  const screenTable = await seatTable(
    base,
    screenRoom.code,
    screenRoom.token,
    null,
    ["Elaine", "Tristan", "Iseult", "Percy"],
  );
  const [screenHost, ...screenGuests] = screenTable;
  const [{ seat: screenWitness }] = screenGuests;
  const attached = await attachScreen(base, screenRoom.code, screenHost.seat);

  check(
    attached.view.game?.phase.name === "team_building",
    `the big screen shows ${JSON.stringify(attached.view.game?.phase)}, not the game in progress`,
  );
  screenHost.seat.socket.close();
  await viewWhere(
    screenWitness,
    (view) =>
      view.players.find((p) => p.id === screenHost.id)?.connected === false,
    10_000,
  );
  console.log(
    `Room ${screenRoom.code}: five seats in a game, a big screen the host let in, and the host's socket closed.`,
  );

  const { code: timedCode, token: timerToken } = await createRoomAs("Mira");
  const timed = await seatTimedTable(base, timedCode, timerToken);
  const vote = await voteAllButOne(timed);

  closeAll(timed);
  console.log(
    `Room ${timedCode}: a ${TURN_TIMER_S} s turn timer; four of five voted (2 approve, 2 reject) and the vote closes in ${Math.round((vote.endsAt - Date.now()) / 1000)} s.`,
  );

  await stopServer(server);
  await online(host, false);
  await online(guest, false);
  console.log("Server stopped. Both pages show that they are reconnecting.");
  await sleep(
    Math.max(0, vote.endsAt - TURN_TIMER_S * 1000 + 12_000 - Date.now()),
  );

  server = await startServer();
  const firstRestartAt = Date.now();

  console.log("Server started again as a new process.");

  await resumeAll(base, screenRoom.code, screenGuests);
  const screenBack = await resumeScreen(base, screenRoom.code, attached.token);
  const screenBackAt = Date.now();
  const awayHostSeat = screenBack.view.players.find(
    (p) => p.id === screenHost.id,
  );

  check(
    screenBack.grant.screenId === attached.screenId &&
      screenBack.grant.token === attached.token,
    `the big screen came back as ${screenBack.grant.screenId}, not ${attached.screenId}`,
  );
  check(
    screenBack.view.game?.phase.name === "team_building",
    `the big screen came back to ${JSON.stringify(screenBack.view.game?.phase)}, not the game in progress`,
  );
  check(
    awayHostSeat?.isHost === true && awayHostSeat.connected === false,
    `the big screen shows the away host as ${JSON.stringify(awayHostSeat)}`,
  );

  const screenHandOver = msUntilView(
    screenGuests[0].seat.socket,
    (view) => view.players.find((p) => p.id === screenHost.id)?.isHost !== true,
    screenBackAt,
    HOST_AWAY_MS + 5000,
  );

  console.log(
    "@6-check-10 The big screen resumed from its token into the game in progress, admitted without the host. OK.",
  );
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

  await resumeAll(base, timedCode, timed);
  const [{ seat: timedFirst }] = timed;
  const questView = await viewWhere(
    timedFirst,
    (view) => view.proposals.length === 1 && view.phase.name === "quest",
    TURN_TIMER_S * 1000 + 10_000,
  );
  const [proposal] = questView.proposals;
  const firedAt = questView.turn.endsAt - TURN_TIMER_S * 1000 - REVEAL_GRACE_MS;
  const lateBy = firedAt - Math.max(vote.endsAt, firstRestartAt);

  check(
    proposal.votes[vote.missingId] === "approve" && proposal.approved,
    `the missing vote was not counted as Approve: ${JSON.stringify(proposal)}`,
  );
  check(
    JSON.stringify(questView.timeouts) ===
      JSON.stringify([
        { kind: "vote", questIndex: 0, playerIds: [vote.missingId] },
      ]),
    `the timeout log after a reload is ${JSON.stringify(questView.timeouts)}`,
  );
  check(
    firedAt >= vote.endsAt,
    `the vote closed ${vote.endsAt - firedAt} ms early`,
  );
  check(
    lateBy < 3000,
    `the vote closed ${lateBy} ms after its deadline or the restart: the turn clock restarted with the server`,
  );
  console.log(
    `The vote timed out across the restart ${firedAt - vote.endsAt} ms after its deadline (${Math.round((vote.endsAt - firstRestartAt) / 1000)} s after the restart); the missing vote counted as Approve, and a fresh socket sees the timeout log. OK.`,
  );

  const questViews = await playOneQuestCard(timed, vote.team);

  check(
    questViews.every((view) => !("playedIds" in view.phase)),
    "a quest view with the timer on names who has played",
  );
  closeAll(timed);
  console.log(
    `With the timer on, every quest view says ${questViews[0].phase.playedCount} of ${vote.team.length} played and names nobody. OK.`,
  );

  await resumeAll(base, endedRoom.code, endedTable);

  for (const { seat, id } of endedTable) {
    const view = await viewWhere(
      seat,
      (v) => v.players.filter((p) => p.connected).length === endedTable.length,
    );

    check(
      view.stage === "lobby" &&
        view.endedEarlyBy === endedHost.id &&
        view.you.id === id &&
        view.players.length === endedTable.length &&
        view.players.every((p) => !p.ready),
      `a room ended early came back as ${JSON.stringify(view)}`,
    );
  }

  closeAll(endedTable);
  console.log(
    "@6g-check-7 The room whose game was ended early is still in the lobby, with all five seats and who ended it. OK.",
  );

  const screenHandOverMs = await screenHandOver;
  const screenGuestSees = screenGuests[0].seat.view;

  check(
    screenHandOverMs === null,
    `with the big screen back, the away host lost the role ${screenHandOverMs} ms after the screen resumed`,
  );
  check(
    screenGuestSees?.players.find((p) => p.id === screenHost.id)?.isHost ===
      true,
    "the away host is no longer the host of the big screen's room",
  );
  console.log(
    `With the big screen attached, the away host kept the role for ${Math.round((Date.now() - screenBackAt) / 1000)} s after the screen resumed. OK.`,
  );
  closeAll(screenGuests);
  screenBack.screen.socket.close();

  const roomWatcher = await openSeat(base, code);

  await roomWatcher.request("room:resume", {
    token: await guest.evaluate(
      (key) => window.localStorage.getItem(key),
      `${SEAT_KEY_PREFIX}${code}`,
    ),
  });
  const hostLeftAt = Date.now();
  const hostMarkedAway = msUntilView(
    roomWatcher.socket,
    (view) =>
      view.players.find((p) => p.id !== view.you.id)?.connected === false,
    hostLeftAt,
    HELD_DOWN_MS + 5000,
  );

  await host.context().close();

  const awayMs = await hostMarkedAway;

  check(
    awayMs !== null,
    `the room still shows the host connected ${HELD_DOWN_MS / 1000 + 5} s after they left`,
  );
  check(
    awayMs < HELD_DOWN_MS,
    `the room marked the host away only ${awayMs} ms after they left`,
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
