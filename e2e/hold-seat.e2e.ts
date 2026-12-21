import { expect, test } from "@playwright/test";
import { seatKey } from "../src/client/session";
import {
  closePlayers,
  createRoom,
  field,
  holdSeat,
  newPlayer,
  onStage,
  players,
} from "./room-helpers";

test.afterEach(closePlayers);

test("holding a seat waits for the join's answer, even a late one", async ({
  browser,
}) => {
  const motion = { reducedMotion: "reduce" } as const;
  const host = await newPlayer(browser, motion);
  const code = await createRoom(host.page, "Wren");
  const guest = await newPlayer(browser, motion);
  const lateAnswers: Array<() => void> = [];

  await guest.context.routeWebSocket(/\/api\/socket\//, (page) => {
    const server = page.connectToServer();
    let joinAnswer: string | null = null;

    page.onMessage((message) => {
      const text = String(message);

      if (text.includes('"event":"room:join"')) {
        joinAnswer = `"type":"ack","id":${/"id":(\d+)/.exec(text)?.[1]},`;
      }

      server.send(message);
    });
    server.onMessage((message) => {
      const text = String(message);

      if (joinAnswer !== null && text.includes(joinAnswer)) {
        lateAnswers.push(() => page.send(message));
      } else {
        page.send(message);
      }
    });
  });

  await guest.page.goto(`/room/${code}`);
  await onStage(guest.page, "lobby");
  await field(guest.page, "Your name").fill("Ansel");
  await guest.page.getByRole("button", { name: "Join room" }).click();
  await expect.poll(() => lateAnswers.length).toBe(1);
  const poller = guest.context.waitForEvent("page");
  const holding = holdSeat(guest.context, code);
  const waiting = await poller;

  await waiting.waitForURL(/\/api\/health$/);
  expect(
    await waiting.evaluate(
      (key) => window.localStorage.getItem(key),
      seatKey(code),
    ),
  ).toBeNull();
  expect(waiting.isClosed()).toBe(false);

  lateAnswers.forEach((send) => send());
  const seat = await holding;

  await expect(
    players(guest.page).filter({ hasText: "Ansel (you)" }),
  ).toHaveCount(1);

  await guest.page.close();
  await expect
    .poll(() => seat.views.at(-1)?.players.map((p) => p.name))
    .toEqual(["Wren", "Ansel"]);
});
