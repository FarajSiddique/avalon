import { expect, type Page } from "@playwright/test";
import { z } from "zod";
import { seatKey } from "../src/client/session";
import type { RoomView } from "../src/shared/views";
import {
  assassinationView,
  endingView,
  type EndingOutcome,
} from "../src/components/table/table-fixtures";
import { hiddenTitle } from "./quest-table";
import { holdClock, STAGE_TIMEOUT } from "./room-helpers";

const CODE = "KNGT";
const CUE_LOG = "data-cue-log";

const requestSchema = z.object({ id: z.number(), event: z.string() });

export interface Mocked {
  page: Page;
  send: (view: RoomView) => void;
}

export interface Frame {
  at: number;
  dom: string;
  title: string;
  live: string | null;
  cues: string | null;
}

export async function mockedRoom(
  page: Page,
  first: RoomView,
  { clock = false }: { clock?: boolean } = {},
): Promise<Mocked> {
  let send: ((view: RoomView) => void) | null = null;

  await page.addInitScript(
    ({ key, token, log }) => {
      window.localStorage.setItem(key, token);
      window.addEventListener("avalon:cue", (event) => {
        if (
          "detail" in event &&
          typeof event.detail === "object" &&
          event.detail !== null &&
          "cue" in event.detail
        ) {
          const root = document.documentElement;
          const heard = root.getAttribute(log);

          root.setAttribute(
            log,
            `${heard ? `${heard},` : ""}${String(event.detail.cue)}`,
          );
        }
      });
    },
    { key: seatKey(CODE), token: "seat-token", log: CUE_LOG },
  );
  await page.routeWebSocket(/\/api\/socket\//, (socket) => {
    const push = (view: RoomView) =>
      socket.send(JSON.stringify({ type: "state", view }));

    send = push;
    socket.onMessage((message) => {
      if (message === "ping") {
        socket.send("pong");

        return;
      }

      const { id, event } = requestSchema.parse(JSON.parse(String(message)));
      const resume = event === "room:resume";

      socket.send(
        JSON.stringify({
          type: "ack",
          id,
          result: {
            ok: true,
            data: resume ? { code: CODE, token: "seat-token" } : null,
          },
        }),
      );

      if (resume) {
        push(first);
      }
    });
  });

  if (clock) {
    await page.clock.install();
  }

  await page.goto(`/room/${CODE}`);
  await expect(page.locator("main[data-step]")).toBeVisible(STAGE_TIMEOUT);

  return { page, send: (view) => send?.(view) };
}

function steadyStyles(markup: string): string {
  return markup
    .replaceAll(/_r_[a-z0-9]+_/g, "_id_")
    .replaceAll(/style="([^"]*)"/g, (_, rules: string) => {
      const kept = rules
        .split(";")
        .map((rule) => rule.trim())
        .filter((rule) => rule && !rule.startsWith("transform:"))
        .toSorted();

      return `style="${kept.join("; ")}"`;
    });
}

export async function frame(page: Page, at: number): Promise<Frame> {
  let last = await readFrame(page, at);

  await expect
    .poll(
      async () => {
        const next = await readFrame(page, at);
        const steady = JSON.stringify(next) === JSON.stringify(last);

        last = next;

        return steady;
      },
      { intervals: [150] },
    )
    .toBe(true);

  return last;
}

async function readFrame(page: Page, at: number): Promise<Frame> {
  return {
    at,
    dom: steadyStyles(
      await page.locator("main[data-step]").evaluate((main) => main.outerHTML),
    ),
    title: await hiddenTitle(page),
    live: await page.locator("[data-timer-announce]").textContent(),
    cues: await page.locator("html").getAttribute(CUE_LOG),
  };
}

export async function startEnding(
  page: Page,
  outcome: EndingOutcome,
  host = false,
): Promise<Mocked> {
  const room = await mockedRoom(page, assassinationView(host), {
    clock: true,
  });

  await expect(page.locator("main[data-step='assassination']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await holdClock(page);
  room.send(endingView(outcome, host));
  await expect(page.locator("main[data-step='game_over']")).toBeVisible(
    STAGE_TIMEOUT,
  );

  return room;
}
