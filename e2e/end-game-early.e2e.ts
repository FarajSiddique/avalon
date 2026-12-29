import { expect, test, type Page } from "@playwright/test";
import { z } from "zod";
import { SCREEN_KEY_PREFIX } from "../src/client/storage-keys";
import {
  closePlayers,
  currentView,
  onStage,
  sendRequest,
} from "./room-helpers";
import { installRoomSocket } from "./room-socket";
import { expectStep, watchGameTable } from "./watch-game-table";

test.afterEach(closePlayers);

const ackSchema = z.object({
  type: z.literal("ack"),
  result: z.object({
    ok: z.boolean(),
    error: z.object({ code: z.string() }).optional(),
  }),
});

async function endAsBigScreen(
  page: Page,
  code: string,
): Promise<string | undefined> {
  await installRoomSocket(page);
  const raw = await page.evaluate(
    async ({ code, tokenKey }) => {
      const token = window.localStorage.getItem(tokenKey);
      const socket = window.openAvalonRoomSocket(code);
      const answer = new Promise<string>((resolve) => {
        socket.addEventListener("message", ({ data }) => {
          const frame = String(data);

          if (!frame.includes('"type":"ack"')) {
            return;
          }

          if (frame.includes('"id":2,')) {
            resolve(frame);
          } else if (frame.includes('"admitted":true')) {
            socket.send(
              JSON.stringify({ id: 2, event: "room:end", payload: null }),
            );
          } else {
            resolve(`the screen was not admitted: ${frame}`);
          }
        });
      });

      await new Promise((resolve) => {
        socket.addEventListener("open", resolve);
      });
      socket.send(
        JSON.stringify({ id: 1, event: "room:watch", payload: { token } }),
      );
      const frame = await answer;

      socket.close();

      return frame;
    },
    { code, tokenKey: `${SCREEN_KEY_PREFIX}${code}` },
  );

  return ackSchema.parse(JSON.parse(raw)).result.error?.code;
}

test(
  "room:end is refused from a guest and a big screen, and the host's takes every seat back to the lobby",
  { tag: ["@6g-check-1", "@6g-check-2", "@6g-check-5"] },
  async ({ browser }) => {
    test.setTimeout(300_000);
    const table = await watchGameTable(
      browser,
      { viewport: { width: 1440, height: 900 } },
      { ladyOfTheLake: false, turnTimer: null },
    );
    const { code, screen, seats } = table;

    await table.start();
    const [wren, kay, ansel] = seats;

    if (!wren || !kay || !ansel) {
      throw new Error("five seats expected");
    }

    await table.confirm(seats);
    await table.propose();
    await table.vote("approve", [kay]);
    await expectStep(screen, "team_vote");
    const before = await currentView(ansel.page, code);

    expect(
      (await sendRequest(kay.page, code, "room:end", null)).result?.error?.code,
    ).toBe("NOT_HOST");
    expect(await endAsBigScreen(screen, code)).toBe("NOT_ALLOWED");
    expect(await currentView(ansel.page, code)).toEqual(before);
    await screen.reload();
    await onStage(screen, "lobby");
    await screen.getByRole("button", { name: "Start the big screen" }).click();
    await expectStep(screen, "team_vote");

    const ended = await sendRequest(wren.page, code, "room:end", null);

    expect(ended.result?.ok, JSON.stringify(ended.result)).toBe(true);
    await expectStep(screen, "lobby");
    await expect(screen.getByTestId("join-qr")).toBeVisible();

    for (const seat of seats) {
      const view = await currentView(seat.page, code);

      expect(view?.stage).toBe("lobby");
      expect(view?.endedEarlyBy).toBe(wren.id);
      expect(view?.players.map((p) => p.id)).toEqual(seats.map((s) => s.id));
      expect(view?.players.some((p) => p.ready)).toBe(false);
    }

    expect(
      (await sendRequest(wren.page, code, "room:end", null)).result?.error
        ?.code,
    ).toBe("NOT_ALLOWED");
  },
);
