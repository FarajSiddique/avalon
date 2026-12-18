import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { z } from "zod";
import {
  BIG_SCREEN_REVEAL,
  ENDING_BRANCH,
  ENDING_OPENING,
} from "../src/components/table/timelines";
import {
  HEARTBEAT_EVERY_MS,
  HEARTBEAT_GRACE_MS,
} from "../src/client/connection";
import { PONG, SOCKET_PATH } from "../src/shared/protocol";
import { closePlayers, holdSeat, STAGE_TIMEOUT } from "./room-helpers";
import { expectSceneBudget } from "./scene-budget";
import { expectStep, watchGameTable, watchRoot } from "./watch-game-table";

test.afterEach(closePlayers);

const OUT = path.join(
  import.meta.dirname,
  "..",
  "docs",
  "design",
  "screenshots",
  "bigscreen",
);

const SCREENS = [
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
] as const;

const SETTLE_FRAMES = 60;
const QUICK_FRAMES = 8;
const LEAD_TIMEOUT = { timeout: 120_000 };

async function drawFrames(page: Page, count: number): Promise<void> {
  await page.evaluate(
    (frames) =>
      new Promise<void>((done) => {
        let drawn = 0;

        const tick = () => {
          drawn += 1;

          if (drawn >= frames) {
            done();
          } else {
            requestAnimationFrame(tick);
          }
        };

        requestAnimationFrame(tick);
      }),
    count,
  );
}

async function capture(
  page: Page,
  name: string,
  width: number,
  frames = SETTLE_FRAMES,
) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

  expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);

  if (frames === SETTLE_FRAMES) {
    await expectSceneBudget(page);
  }

  await page.evaluate(() => document.fonts.ready);
  await drawFrames(page, frames);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({
    path: path.join(OUT, `${name}-${width}.jpg`),
    type: "jpeg",
    quality: 82,
    timeout: 60_000,
  });
}

async function captureHeld(
  page: Page,
  kind: "vote" | "quest",
  name: string,
  width: number,
) {
  const root = watchRoot(page);

  await expect(root).toHaveAttribute(
    "data-big-screen-reveal",
    kind,
    STAGE_TIMEOUT,
  );
  await capture(page, name, width, QUICK_FRAMES);
  await expect(root).toHaveAttribute("data-big-screen-reveal", kind, {
    timeout: 100,
  });
}

const revealSchema = z.array(z.object({ kind: z.string(), at: z.number() }));

async function recordReveals(page: Page): Promise<void> {
  await watchRoot(page).evaluate((root) => {
    const seen: Array<{ kind: string; at: number }> = [];

    new MutationObserver(() => {
      const kind = root.getAttribute("data-big-screen-reveal") ?? "none";

      if (seen.at(-1)?.kind !== kind) {
        seen.push({ kind, at: performance.now() });
        document.documentElement.dataset.reveals = JSON.stringify(seen);
      }
    }).observe(root, {
      attributes: true,
      attributeFilter: ["data-big-screen-reveal"],
    });
  });
}

async function reveals(page: Page) {
  return revealSchema.parse(
    JSON.parse(
      await page.evaluate(
        () => document.documentElement.dataset.reveals ?? "[]",
      ),
    ),
  );
}

async function through(page: Page, kind: "vote" | "quest" | "ending") {
  await expect(watchRoot(page)).toHaveAttribute(
    "data-big-screen-reveal",
    kind,
    STAGE_TIMEOUT,
  );
  await moveOn(page);
}

async function moveOn(page: Page) {
  await expect(watchRoot(page)).not.toHaveAttribute("data-big-screen-reveal", {
    timeout: 20_000,
  });
}

const HOLD = {
  ...BIG_SCREEN_REVEAL,
  ending: ENDING_OPENING.strike + ENDING_BRANCH.end,
} as const;

const FINAL_STATE_FILMED_MS = 2500;

function filmFrames() {
  let filmedUpTo = 0;

  return {
    start: async (page: Page): Promise<void> => {
      await page.screencast.start({
        onFrame: ({ timestamp }) => {
          filmedUpTo = Math.max(filmedUpTo, timestamp);
        },
      });
    },
    holdFinalState: async (): Promise<void> => {
      const shownAt = Date.now();

      await expect
        .poll(() => filmedUpTo, STAGE_TIMEOUT)
        .toBeGreaterThanOrEqual(shownAt + FINAL_STATE_FILMED_MS);
    },
  };
}

async function saveFilm(page: Page, outputDir: string): Promise<void> {
  const video = page.video();

  expect(video).not.toBeNull();
  await video?.saveAs(path.join(outputDir, "video.webm"));
  await video?.delete();
}

const CLOCK_STEP_MS = 2000;
const PONG_AGE_LIMIT_MS = HEARTBEAT_EVERY_MS + HEARTBEAT_GRACE_MS;
const PONG_AGE_MARGIN_MS = 4000;
const PONG_AGE_BEFORE_STEP_MS =
  PONG_AGE_LIMIT_MS - PONG_AGE_MARGIN_MS - CLOCK_STEP_MS;

interface RoomSocketWords {
  pong: string;
  path: string;
}

function watchRoomSocket(words: RoomSocketWords): void {
  const Real = window.WebSocket;
  let made = 0;

  window.WebSocket = class extends Real {
    constructor(url: string | URL, protocols?: string | Array<string>) {
      super(url, protocols);

      if (!String(url).includes(words.path)) {
        return;
      }

      made += 1;
      document.documentElement.dataset.roomSockets = String(made);

      if (made > 1) {
        return;
      }

      document.documentElement.dataset.firstSocket = "connecting";
      this.addEventListener("open", () => {
        document.documentElement.dataset.firstSocket = "open";
        document.documentElement.dataset.firstSocketHeardAt = String(
          Date.now(),
        );
      });
      this.addEventListener("message", (event) => {
        if (event.data === words.pong) {
          document.documentElement.dataset.firstSocketHeardAt = String(
            Date.now(),
          );
        }
      });
      this.addEventListener("close", () => {
        document.documentElement.dataset.firstSocket = "closed";
      });
    }
  };
}

async function installClock(page: Page): Promise<void> {
  await page.addInitScript(watchRoomSocket, { pong: PONG, path: SOCKET_PATH });
  await page.clock.install();
}

async function firstRoomSocket(page: Page) {
  return page.evaluate(() => {
    const { roomSockets, firstSocket } = document.documentElement.dataset;

    return { roomSockets, firstSocket };
  });
}

async function expectFirstRoomSocketOpen(page: Page): Promise<void> {
  expect(await firstRoomSocket(page)).toEqual({
    roomSockets: "1",
    firstSocket: "open",
  });
}

async function pongAgeOnceFresh(page: Page): Promise<number> {
  const waited = await page.waitForFunction(
    (fresh) => {
      const { firstSocket, firstSocketHeardAt } =
        document.documentElement.dataset;

      if (firstSocket === "closed") {
        return { closed: true, age: 0 };
      }

      const age = Date.now() - Number(firstSocketHeardAt);

      return firstSocket === "open" && age <= fresh
        ? { closed: false, age }
        : false;
    },
    PONG_AGE_BEFORE_STEP_MS,
    { polling: 100, ...STAGE_TIMEOUT },
  );
  const fresh = await waited.jsonValue();

  if (!fresh || fresh.closed) {
    throw new Error("The first room socket closed during a reveal hold.");
  }

  return fresh.age;
}

async function skipHold(page: Page, kind: keyof typeof HOLD) {
  for (let left = HOLD[kind]; left > 0; left -= CLOCK_STEP_MS) {
    const step = Math.min(CLOCK_STEP_MS, left);
    const age = await pongAgeOnceFresh(page);

    expect(
      age + step,
      "pong age the heartbeat can measure after this step",
    ).toBeLessThanOrEqual(PONG_AGE_LIMIT_MS - PONG_AGE_MARGIN_MS);
    await page.clock.fastForward(step);
  }

  await expect(watchRoot(page)).not.toHaveAttribute("data-big-screen-reveal");
}

async function skipThrough(page: Page, kind: keyof typeof HOLD) {
  await expect(watchRoot(page)).toHaveAttribute(
    "data-big-screen-reveal",
    kind,
    STAGE_TIMEOUT,
  );
  await skipHold(page, kind);
}

for (const size of SCREENS) {
  test.describe(`game ${size.width}`, { tag: "@6e-watch-game" }, () => {
    test("every phase", async ({ browser }) => {
      test.setTimeout(900_000);
      const table = await watchGameTable(
        browser,
        { viewport: size, reducedMotion: "reduce" },
        { ladyOfTheLake: true, turnTimer: 60 },
        installClock,
      );
      const { screen, seats } = table;
      const width = size.width;

      await table.start();
      await table.confirm(seats.slice(0, 3));
      await expect(
        screen.locator("[data-tag][data-status='ready']"),
      ).toHaveCount(3);
      await capture(screen, "01-role-reveal", width);
      await table.confirm(seats.slice(3));

      await expectStep(screen, "team_building");
      const first = await table.now();
      const leader = table.seatOf(first.leaderId);
      const pick = seats.find((s) => s.id !== leader.id);

      await table.draft([leader.id, pick?.id ?? ""]);
      await expect(screen.locator("[data-watch-line='count']")).toHaveText(
        "2 of 2 chosen",
      );
      await expect(screen.locator("[data-turn-timer]")).toBeVisible();
      await capture(screen, "02-team-building-countdown", width);

      await leader.page.close();
      await expect(screen.locator("[data-watch-line='waiting']")).toHaveText(
        `Waiting for ${leader.name} (away).`,
      );
      await expect(
        screen.locator(`[data-tag][data-status='away']`),
      ).toHaveCount(1);
      await capture(screen, "03-away-seat", width);

      await expect(screen.locator("[data-timeout-notice='lead']")).toBeVisible(
        LEAD_TIMEOUT,
      );
      await capture(screen, "04-lead-timed-out", width);

      const back = await holdSeat(leader.context, table.code);

      leader.page = back.page;
      const team = await table.propose();

      await expectStep(screen, "team_vote");
      await table.vote("approve", seats.slice(0, 3));
      await expect(screen.locator("[data-watch-line='count']")).toHaveText(
        "3 of 5 have voted.",
      );
      await capture(screen, "05-team-vote", width);
      await table.vote("approve", seats.slice(3));
      await captureHeld(screen, "vote", "06-vote-reveal", width);
      await moveOn(screen);

      await expectStep(screen, "quest");
      await table.play(team, 1);
      await expect(screen.locator("[data-watch-line='count']")).toHaveText(
        `1 of ${team.length} cards played`,
      );
      await capture(screen, "07-quest", width);
      await table.play(team.slice(1));
      await captureHeld(screen, "quest", "08-quest-reveal", width);
      await skipHold(screen, "quest");

      const second = await table.propose();

      await table.vote("approve");
      await skipThrough(screen, "vote");
      await table.play(second);
      await skipThrough(screen, "quest");

      await expectStep(screen, "lady");
      await capture(screen, "09-lady", width);
      await table.examine();
      await expect(screen.locator("[data-lady-line]")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await capture(screen, "10-lady-line", width);

      const third = await table.propose();

      await table.vote("approve");
      await skipThrough(screen, "vote");
      await table.play(third);
      await skipThrough(screen, "quest");

      await expectStep(screen, "assassination");
      await capture(screen, "11-assassination", width);
      await table.assassinate();
      await expectStep(screen, "game_over");
      await skipThrough(screen, "ending");
      await expect(screen.locator("[data-roles]")).toBeVisible();
      await capture(screen, "12-game-over-roles", width);
      await expectFirstRoomSocketOpen(screen);
    });
  });
}

test.describe("game 1440", { tag: "@6e-watch-game" }, () => {
  test("a lead that times out on the fifth rejection", async ({ browser }) => {
    test.setTimeout(600_000);
    const table = await watchGameTable(
      browser,
      { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" },
      { ladyOfTheLake: false, turnTimer: 30 },
      installClock,
    );
    const { screen, seats } = table;

    await table.start();
    await table.confirm(seats);

    for (let round = 0; round < 4; round += 1) {
      await table.propose();
      await table.vote("reject");
    }

    await expect(watchRoot(screen)).toHaveAttribute(
      "data-step",
      "game_over",
      LEAD_TIMEOUT,
    );
    await skipThrough(screen, "ending");
    const notice = screen.locator("[data-timeout-notice='lead']");

    await expect(notice).toBeVisible(LEAD_TIMEOUT);
    await expect(notice).toContainText("That was the fifth rejection.");
    await capture(screen, "13-fifth-rejection-lead-timed-out", 1440);
    await expectFirstRoomSocketOpen(screen);
  });

  test("reveals move on by themselves", async ({ browser }, info) => {
    test.setTimeout(600_000);
    const film = filmFrames();
    const table = await watchGameTable(
      browser,
      {
        viewport: { width: 1440, height: 900 },
        reducedMotion: "no-preference",
        recordVideo: {
          dir: info.outputPath("raw"),
          size: { width: 1440, height: 900 },
        },
      },
      { ladyOfTheLake: false },
      film.start,
    );
    const { screen, seats } = table;

    try {
      await table.start();
      await table.confirm(seats);
      await expectStep(screen, "team_building");
      const team = await table.propose();

      await table.vote("approve");
      await through(screen, "vote");
      await expectStep(screen, "quest");
      await table.play(team);
      await through(screen, "quest");
      await expectStep(screen, "team_building");
      await expect(screen.getByTestId("watch-title")).toHaveText(
        /is choosing a team of 3\.$/,
      );
      await film.holdFinalState();
    } finally {
      await screen.screencast.stop();
      await screen.context().close();
    }

    await saveFilm(screen, info.outputDir);
  });

  test("quest three before the ending", async ({ browser }, info) => {
    test.setTimeout(600_000);
    const film = filmFrames();
    const table = await watchGameTable(
      browser,
      {
        viewport: { width: 1440, height: 900 },
        reducedMotion: "no-preference",
        recordVideo: {
          dir: info.outputPath("raw"),
          size: { width: 1440, height: 900 },
        },
      },
      { ladyOfTheLake: false },
      film.start,
    );
    const { screen, seats } = table;
    const root = watchRoot(screen);

    try {
      await table.start();
      await table.confirm(seats);

      for (let quest = 0; quest < 3; quest += 1) {
        await expectStep(screen, "team_building");
        const team = await table.propose();

        await table.vote("approve");
        await through(screen, "vote");
        await expectStep(screen, "quest");

        if (quest === 2) {
          await recordReveals(screen);
        }

        await table.play(team);

        if (quest < 2) {
          await through(screen, "quest");
        }
      }

      await expect(root).toHaveAttribute(
        "data-big-screen-reveal",
        "quest",
        STAGE_TIMEOUT,
      );
      await table.assassinate();
      await expectStep(screen, "game_over");
      await expect(root).toHaveAttribute("data-big-screen-reveal", "quest");
      await capture(screen, "14-quest-three-before-ending", 1440, QUICK_FRAMES);
      await expect
        .poll(() => reveals(screen), STAGE_TIMEOUT)
        .toContainEqual(expect.objectContaining({ kind: "none" }));
      const seen = await reveals(screen);
      const [quest, ending] = seen.map((r) => r.at);

      expect(seen.map((r) => r.kind)).toEqual(["quest", "ending", "none"]);
      expect((ending ?? 0) - (quest ?? 0)).toBeGreaterThanOrEqual(
        BIG_SCREEN_REVEAL.quest - 100,
      );
      await film.holdFinalState();
    } finally {
      await screen.screencast.stop();
      await screen.context().close();
    }

    await saveFilm(screen, info.outputDir);
  });
});
