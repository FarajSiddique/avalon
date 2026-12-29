import { expect, test, type Page } from "@playwright/test";
import { z } from "zod";
import { seatKey } from "../src/client/session";
import {
  assassinationView,
  endingView,
} from "../src/components/table/table-fixtures";
import {
  ENDING_BRANCH,
  ENDING_OPENING,
} from "../src/components/table/timelines";
import type { GameView } from "../src/shared/views";
import { mockedRoom } from "./mock-room";
import {
  closePlayers,
  confirmAll,
  currentView,
  newPlayer,
  openGamePage,
  players,
  rejectFiveTeams,
  sendRequest,
  STAGE_TIMEOUT,
  startHeldGame,
} from "./room-helpers";
import { installRoomSocket } from "./room-socket";
import { expectStep, watchGameTable, type WatchSeat } from "./watch-game-table";

test.afterEach(closePlayers);

const answerSchema = z.union([
  z.object({ type: z.literal("closed"), reason: z.string() }),
  z.object({
    type: z.literal("ack"),
    result: z.object({
      ok: z.boolean(),
      error: z.object({ code: z.string() }).optional(),
    }),
  }),
]);

async function sendLeave(page: Page, code: string): Promise<string> {
  await installRoomSocket(page);
  const raw = await page.evaluate(
    async ({ code, tokenKey }) => {
      const token = window.localStorage.getItem(tokenKey);
      const socket = window.openAvalonRoomSocket(code);
      const answer = new Promise<string>((resolve) => {
        socket.addEventListener("message", ({ data }) => {
          const frame = String(data);

          if (frame.includes('"type":"ack"') && frame.includes('"id":1,')) {
            socket.send(
              JSON.stringify({ id: 2, event: "room:leave", payload: null }),
            );
          } else if (
            frame.includes('"type":"closed"') ||
            (frame.includes('"type":"ack"') && frame.includes('"id":2,'))
          ) {
            resolve(frame);
          }
        });
      });

      await new Promise((resolve) => {
        socket.addEventListener("open", resolve);
      });
      socket.send(
        JSON.stringify({ id: 1, event: "room:resume", payload: { token } }),
      );
      const frame = await answer;

      socket.close();

      return frame;
    },
    { code, tokenKey: seatKey(code) },
  );
  const answer = answerSchema.parse(JSON.parse(raw));

  return answer.type === "closed"
    ? answer.reason
    : (answer.result.error?.code ?? "ok");
}

test("room:leave at game over works for a guest and for the host, in front of a big screen (issue 268)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const table = await watchGameTable(
    browser,
    { viewport: { width: 1440, height: 900 } },
    { ladyOfTheLake: false },
  );
  const { code, screen, seats } = table;

  await table.start();
  const [wren, kay, ansel, bram] = seats;

  if (!wren || !kay || !ansel || !bram) {
    throw new Error("five seats expected");
  }

  expect(await sendLeave(ansel.page, code)).toBe("NOT_ALLOWED");
  expect(await sendLeave(wren.page, code)).toBe("NOT_ALLOWED");
  await table.confirm(seats);

  for (let round = 0; round < 5; round += 1) {
    await table.propose();
    await table.vote("reject");
  }

  await expectStep(screen, "game_over");
  const roles = screen.locator("[data-roles]");
  const away = screen.locator("[data-tag][data-status='away']");

  await expect(roles).toBeVisible(STAGE_TIMEOUT);
  await expect(away).toHaveCount(0);
  const rolesBefore = await roles.innerText();
  const before = await currentView(bram.page, code);

  expect(before?.players).toHaveLength(5);

  expect(await sendLeave(ansel.page, code)).toBe("left");
  await expect(away).toHaveCount(1);
  const afterGuest = await currentView(bram.page, code);

  expect(afterGuest?.phase).toEqual(before?.phase);
  expect(afterGuest?.players.map((p) => p.id)).toEqual(
    before?.players.map((p) => p.id),
  );

  expect(await sendLeave(wren.page, code)).toBe("left");
  await expect(away).toHaveCount(2);
  await expectStep(screen, "game_over");
  expect(await roles.innerText()).toBe(rolesBefore);
  const afterHost = await currentView(kay.page, code);

  expect(afterHost?.phase).toEqual(before?.phase);
  expect(afterHost?.players.map((p) => p.id)).toEqual(
    before?.players.map((p) => p.id),
  );

  const gone = await sendRequest(wren.page, code, "room:reset", null);

  expect(gone.result?.error?.code).toBe("NOT_IN_ROOM");
  const reset = await sendRequest(kay.page, code, "room:reset", null);

  expect(reset.result?.ok, JSON.stringify(reset.result)).toBe(true);
  await expectStep(screen, "lobby");
  expect(
    (await currentView(bram.page, code))?.players.map((p) => p.id),
  ).toEqual(seats.filter((s) => s !== wren && s !== ansel).map((s) => s.id));
});

test("a guest's Leave room button works at the end screen, and those who stay keep it whole (issue 268)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const names = ["Wren", "Ansel", "Bram", "Cora", "Dov"];
  const game = await startHeldGame(browser, names, {
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  const table = game.asTable();
  const [wren, ansel, bram] = game.players;

  if (!wren || !ansel || !bram) {
    throw new Error("five players expected");
  }

  await game.hostPage.close();
  await confirmAll(table);
  await rejectFiveTeams(table);
  const leaver = await openGamePage(ansel, game.code);
  const stayer = await openGamePage(bram, game.code);
  const roles = stayer.locator("[data-roles]");

  await expect(roles).toBeVisible(STAGE_TIMEOUT);
  const rolesBefore = await roles.innerText();

  await leaver.getByRole("button", { name: "Leave room" }).click();
  await expect(
    leaver.getByRole("button", { name: "Create a room" }),
  ).toBeVisible(STAGE_TIMEOUT);
  await expect(stayer.locator("[data-tag][data-status='away']")).toHaveCount(1);
  expect(await roles.innerText()).toBe(rolesBefore);

  for (const name of names) {
    expect(rolesBefore).toContain(name);
  }

  expect(await sendLeave(wren.held, game.code)).toBe("left");
  await stayer.getByRole("button", { name: "Back to lobby" }).click();
  await expect(players(stayer)).toHaveCount(3, STAGE_TIMEOUT);
  await expect(players(stayer).first()).toContainText("Bram (you)");
});

const PHONE = { width: 390, height: 844 };
const DESK = { width: 1440, height: 900 };

const onScreen = (view: GameView): GameView => ({ ...view, bigScreen: true });
const leaveButton = (page: Page) =>
  page.getByRole("button", { name: "Leave room" });
const lobbyButton = (page: Page) =>
  page.getByRole("button", { name: "Back to lobby" });

async function expectTouchTarget(page: Page): Promise<void> {
  for (const viewport of [DESK, PHONE]) {
    await page.setViewportSize(viewport);
    await leaveButton(page).scrollIntoViewIfNeeded();
    const box = await leaveButton(page).boundingBox();

    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
}

async function leaveByKeyboard(page: Page): Promise<void> {
  await leaveButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Create a room" })).toBeVisible(
    STAGE_TIMEOUT,
  );
}

test("the host's Leave room button on the end screen passes host to the next connected player (issue 289)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const names = ["Wren", "Ansel", "Bram", "Cora", "Dov"];
  const game = await startHeldGame(browser, names, {
    viewport: PHONE,
    reducedMotion: "reduce",
  });
  const table = game.asTable();
  const [wren, ansel, bram] = game.players;

  if (!wren || !ansel || !bram) {
    throw new Error("five players expected");
  }

  await game.hostPage.close();
  await confirmAll(table);
  const host = await openGamePage(wren, game.code);

  await expect(host.locator("main[data-step='team_building']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await expect(leaveButton(host)).toHaveCount(0);
  await host.close();
  await rejectFiveTeams(table);

  const leaver = await openGamePage(wren, game.code);
  const heir = await openGamePage(ansel, game.code);
  const roles = heir.locator("[data-roles]");

  await expect(roles).toBeVisible(STAGE_TIMEOUT);
  await expect(lobbyButton(heir)).toHaveCount(0);
  const rolesBefore = await roles.innerText();

  await expect(lobbyButton(leaver)).toBeVisible(STAGE_TIMEOUT);
  await expectTouchTarget(leaver);
  await leaveByKeyboard(leaver);

  await expect(lobbyButton(heir)).toBeVisible();
  expect(await roles.innerText()).toBe(rolesBefore);
  const bystander = await openGamePage(bram, game.code);

  await expect(leaveButton(bystander)).toBeVisible(STAGE_TIMEOUT);
  await expect(lobbyButton(bystander)).toHaveCount(0);
  await lobbyButton(heir).click();
  await expect(players(heir)).toHaveCount(4, STAGE_TIMEOUT);
});

test("the Leave room buttons on the controllers work for the host and a guest, and the big screen keeps the result (issue 289)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const table = await watchGameTable(
    browser,
    { viewport: DESK },
    { ladyOfTheLake: false },
  );
  const { code, screen, seats } = table;

  await table.start();
  const [wren, kay, ansel] = seats;

  if (!wren || !kay || !ansel) {
    throw new Error("five seats expected");
  }

  const open = async (seat: WatchSeat) => {
    const page = await seat.context.newPage();

    await page.goto(`/room/${code}`);
    await expect(page.getByTestId("controller")).toBeVisible(STAGE_TIMEOUT);

    return page;
  };

  const host = await open(wren);
  const heir = await open(kay);
  const guest = await open(ansel);
  const phones = [host, heir, guest];

  await table.confirm(seats);

  for (const phone of phones) {
    await expect(phone.getByTestId("controller")).toHaveAttribute(
      "data-controller",
      "team_building",
    );
    await expect(leaveButton(phone)).toHaveCount(0);
  }

  for (let round = 0; round < 5; round += 1) {
    await table.propose();
    await table.vote("reject");
  }

  await expectStep(screen, "game_over");
  const roles = screen.locator("[data-roles]");
  const away = screen.locator("[data-tag][data-status='away']");

  await expect(roles).toBeVisible(STAGE_TIMEOUT);
  const rolesBefore = await roles.innerText();

  for (const phone of phones) {
    await expect(leaveButton(phone)).toBeVisible(STAGE_TIMEOUT);
    await expectTouchTarget(phone);
  }

  await expect(lobbyButton(heir)).toHaveCount(0);
  await leaveByKeyboard(host);
  await expect(lobbyButton(heir)).toBeVisible();
  await expect(lobbyButton(guest)).toHaveCount(0);
  await expect(away).toHaveCount(1);
  await leaveByKeyboard(guest);
  await expect(away).toHaveCount(2);
  await expectStep(screen, "game_over");
  expect(await roles.innerText()).toBe(rolesBefore);
  await expect(heir.locator("[data-result-line='evil']")).toBeVisible();

  await lobbyButton(heir).click();
  await expectStep(screen, "lobby");
});

for (const isHost of [true, false]) {
  test(`a controller shows Leave room to ${isHost ? "the host" : "a guest"} only after the ending, and says when it fails (issue 289)`, async ({
    browser,
  }) => {
    const message = "The room did not let you go.";
    const { page } = await newPlayer(browser, { viewport: PHONE });
    const room = await mockedRoom(page, onScreen(assassinationView(isHost)), {
      clock: "frozen",
      scene: false,
      refuse: { event: "room:leave", message },
    });

    await expect(leaveButton(page)).toHaveCount(0);
    room.send(onScreen(endingView("miss", isHost)));
    await expect(page.getByTestId("controller")).toHaveAttribute(
      "data-holding",
      "ending",
    );
    await expect(leaveButton(page)).toHaveCount(0);
    await page.clock.fastForward(ENDING_OPENING.strike + ENDING_BRANCH.end);
    await leaveButton(page).click();
    await expect(page.getByRole("alert")).toHaveText(message);
    await expect(leaveButton(page)).toBeVisible();
  });
}
