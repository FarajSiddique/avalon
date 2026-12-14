import { expect, test, type Page } from "@playwright/test";
import { withoutWebGL } from "./no-webgl";
import {
  closePlayers,
  createRoom,
  joinRoom,
  newPlayer,
  players,
} from "./room-helpers";

test.afterEach(closePlayers);

const notice = (page: Page) =>
  page.getByRole("heading", { name: "This game needs 3D graphics" });

function countSockets(page: Page) {
  const count = { opened: 0 };

  page.on("websocket", (socket) => {
    if (socket.url().includes("/api/socket/")) {
      count.opened += 1;
    }
  });

  return count;
}

test("without WebGL the landing shows the notice, not the form", async ({
  page,
}) => {
  await withoutWebGL(page);
  await page.goto("/");
  await expect(notice(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Create a room" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: "Join" })).toHaveCount(0);
});

test("a room link without WebGL shows the notice and takes no seat", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");
  const stranger = await newPlayer(browser);
  const sockets = countSockets(stranger.page);

  await withoutWebGL(stranger.page);
  await stranger.page.goto(`/room/${code}`);
  await expect(notice(stranger.page)).toBeVisible();
  await expect(
    stranger.page.getByRole("textbox", { name: "Your name" }),
  ).toHaveCount(0);
  await stranger.page.waitForTimeout(1000);
  expect(sockets.opened).toBe(0);
  await expect(players(host.page)).toHaveCount(1);
});

test("a seated guest who reopens without WebGL is away, not reseated", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");
  const guest = await newPlayer(browser);

  await joinRoom(guest.page, code, "Ansel");
  await expect(players(host.page).nth(1)).toHaveAttribute(
    "data-connected",
    "true",
  );

  const again = await guest.context.newPage();
  const sockets = countSockets(again);

  await withoutWebGL(again);
  await guest.page.close();
  await again.goto(`/room/${code}`);
  await expect(notice(again)).toBeVisible();
  await expect(players(host.page).nth(1)).toHaveAttribute(
    "data-connected",
    "false",
  );
  expect(sockets.opened).toBe(0);
});

test("a context lost after joining offers to reload the table and keeps the seat", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");
  const guest = await newPlayer(browser);

  await joinRoom(guest.page, code, "Ansel");
  const lost = await guest.page.evaluate(() => {
    const lose = document
      .querySelector<HTMLCanvasElement>("[data-stage-host] canvas")
      ?.getContext("webgl2")
      ?.getExtension("WEBGL_lose_context");

    lose?.loseContext();

    return lose !== undefined && lose !== null;
  });

  expect(lost).toBe(true);
  await expect(guest.page.locator("[data-stage-recovery]")).toBeVisible();
  await expect(notice(guest.page)).toHaveCount(0);
  await expect(players(guest.page)).toHaveCount(2);

  const reload = guest.page.getByRole("button", { name: "Reload table" });

  await expect(reload).toBeVisible({ timeout: 15_000 });
  await expect(players(host.page).nth(1)).toHaveAttribute(
    "data-connected",
    "true",
  );

  await reload.click();
  await expect(guest.page.locator("[data-stage-recovery]")).toHaveCount(0, {
    timeout: 30_000,
  });
  await expect(notice(guest.page)).toHaveCount(0);
  await expect(players(host.page).nth(1)).toHaveAttribute(
    "data-connected",
    "true",
  );
});
