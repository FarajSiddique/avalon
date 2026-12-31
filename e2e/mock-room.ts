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
import { STAGE_TIMEOUT } from "./room-helpers";

const CODE = "KNGT";
const CUE_LOG = "data-cue-log";

const requestSchema = z.object({ id: z.number(), event: z.string() });

type Answer = "ok" | { code: string; message: string };

export interface Mocked {
  page: Page;
  send: (view: RoomView) => void;
  requests: () => ReadonlyArray<string>;
  answer: (answer: Answer) => void;
}

export interface Frame {
  at: number;
  dom: string;
  title: string;
  live: string | null;
  cues: string | null;
}

const FROZEN = Date.parse("2026-12-01T20:00:00Z");
const SETTLE = 4000;
const STEP = 100;
const LAYOUT_SETTLE = 300;

export async function mockedRoom(
  page: Page,
  first: RoomView,
  {
    clock = false,
    stats = false,
    scene = true,
    refuse,
    hold,
  }: {
    clock?: boolean | "frozen";
    stats?: boolean;
    scene?: boolean;
    refuse?: { event: string; message: string };
    hold?: string;
  } = {},
): Promise<Mocked> {
  let send: ((view: RoomView) => void) | null = null;
  const requests: Array<string> = [];
  const held: Array<(answer: Answer) => void> = [];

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

      requests.push(event);

      if (event === hold) {
        held.push((answer) =>
          socket.send(
            JSON.stringify({
              type: "ack",
              id,
              result:
                answer === "ok"
                  ? { ok: true, data: null }
                  : { ok: false, error: answer },
            }),
          ),
        );

        return;
      }

      if (event === refuse?.event) {
        socket.send(
          JSON.stringify({
            type: "ack",
            id,
            result: {
              ok: false,
              error: { code: "NOT_ALLOWED", message: refuse.message },
            },
          }),
        );

        return;
      }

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

  if (clock === "frozen") {
    await page.clock.install({ time: FROZEN });
    await page.clock.pauseAt(FROZEN + 1000);
  } else if (clock) {
    await page.clock.install();
  }

  await page.goto(`/room/${CODE}${stats ? "?stats=1" : ""}`);
  await expect(
    page.locator(
      "main[data-step], main[data-role-stage], main[data-controller]",
    ),
  ).toBeVisible(STAGE_TIMEOUT);

  if (clock === "frozen") {
    if (scene) {
      await expect(page.locator("[data-stage-host] canvas")).toBeVisible(
        STAGE_TIMEOUT,
      );
    }

    await page.evaluate(async () => {
      await Promise.all([...document.fonts].map((face) => face.load()));
    });

    for (let at = 0; at < SETTLE; at += STEP) {
      await page.clock.fastForward(STEP);
    }
  }

  return {
    page,
    send: (view) => send?.(view),
    requests: () => requests,
    answer: (answer) => {
      const reply = held.shift();

      if (!reply) {
        throw new Error("No request is waiting for an answer");
      }

      reply(answer);
    },
  };
}

function steadyStyles(markup: string): string {
  return markup
    .replaceAll(/_r_[a-z0-9]+_/g, "_id_")
    .replaceAll(/style="([^"]*)"/g, (_, rules: string) => {
      const kept = rules
        .split(";")
        .map((rule) => rule.trim())
        .filter(
          (rule) =>
            rule &&
            !rule.startsWith("transform:") &&
            !rule.startsWith("z-index:"),
        )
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
  stats = false,
): Promise<Mocked> {
  const room = await mockedRoom(page, assassinationView(host), {
    clock: "frozen",
    stats,
  });

  await expect(page.locator("main[data-step='assassination']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  room.send(endingView(outcome, host));
  await expect(page.locator("main[data-step='game_over']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await expect.poll(() => staleInsets(page), STAGE_TIMEOUT).toBe(false);
  await settleLayout(page);

  return room;
}

async function settleLayout(page: Page): Promise<void> {
  let last = "";

  await expect
    .poll(
      async () => {
        await finishTransitions(page);
        await page.waitForTimeout(LAYOUT_SETTLE);
        const now = await layoutPrint(page);
        const still = now === last;

        last = now;

        return still;
      },
      { ...STAGE_TIMEOUT, intervals: [0] },
    )
    .toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
}

async function layoutPrint(page: Page): Promise<string> {
  return page.locator("main[data-step]").evaluate((main) => {
    const slot = main.querySelector("[data-stage-slot]");
    const box = slot?.getBoundingClientRect();

    return JSON.stringify([
      main.getAttribute("style"),
      box && [box.x, box.y, box.width, box.height],
    ]);
  });
}

export async function finishTransitions(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      if (Number.isFinite(animation.effect?.getComputedTiming().endTime)) {
        animation.finish();
      }
    }
  });
}

async function staleInsets(page: Page): Promise<boolean> {
  return page.locator("main[data-step]").evaluate((main) => {
    const insets = {
      "--head-h": main.querySelector("header"),
      "--pinned-h": main.querySelector(".sl-sheet > :last-child"),
      "--peek-h": main.querySelector("[data-sheet-peek]"),
    };

    return Object.entries(insets).some(
      ([name, panel]) =>
        panel !== null &&
        main.style.getPropertyValue(name) !==
          `${Math.round(panel.getBoundingClientRect().height)}px`,
    );
  });
}
