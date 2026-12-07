import { expect, test } from "@playwright/test";
import {
  closePlayers,
  createRoom,
  holdSeat,
  joinRoom,
  newPlayer,
} from "./room-helpers";

/**
 * `holdSeat` (the test helper that keeps a seat on a plain page) must not
 * run ahead of the join. The room sends the joined lobby before it answers
 * the join, and the page stores the seat's token only on that answer.
 */

test.afterEach(closePlayers);

test("holding a seat waits for the join's answer, even a late one", async ({
  browser,
}) => {
  const motion = { reducedMotion: "reduce" } as const;
  const host = await newPlayer(browser, motion);
  const code = await createRoom(host.page, "Wren");
  const guest = await newPlayer(browser, motion);
  const lateAnswers: Array<() => void> = [];

  // The guest's join is answered only when the test says so. Every other
  // frame passes through as is.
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

  // The seat shows before its token is stored.
  await joinRoom(guest.page, code, "Ansel");
  const holding = holdSeat(guest.context, code);

  setTimeout(() => lateAnswers.forEach((send) => send()), 2000);
  const seat = await holding;

  await guest.page.close();
  await expect
    .poll(() => seat.views.at(-1)?.players.map((p) => p.name))
    .toEqual(["Wren", "Ansel"]);
});
