import { renameSync } from "node:fs";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { z } from "zod";
import type { RoomView } from "../src/shared/views";
import { capturer, frameCapturer, VIEWPORTS } from "./game-capture";
import {
  continueFrom,
  questTableKeeping,
  roleOf,
  round,
  type Seat,
} from "./quest-table";
import { endingView } from "../src/components/table/table-fixtures";
import { mockedRoom, startEnding } from "./mock-room";
import {
  closePlayers,
  holdClock,
  newPlayer,
  onStage,
  openGamePage,
  releaseClock,
  sendRequest,
  STAGE_TIMEOUT,
} from "./room-helpers";

test.afterEach(closePlayers);

type Viewport = (typeof VIEWPORTS)[number];

const HALF_HOLD_MS = 500;
const HOLD_PROPERTY = "--hold-progress";

async function freezeHoldFillAt(button: Locator, ms: number): Promise<void> {
  await button.evaluate(
    (node: HTMLElement, { at, property }) => {
      node.addEventListener("transitionrun", (event) => {
        if (event.target !== node || event.propertyName !== property) {
          return;
        }

        for (const animation of node.getAnimations()) {
          if (
            "transitionProperty" in animation &&
            animation.transitionProperty === property
          ) {
            animation.pause();
            animation.currentTime = at;
          }
        }
      });
    },
    { at: ms, property: HOLD_PROPERTY },
  );
}

async function settleHoldButton(button: Locator, ms: number): Promise<void> {
  await button.evaluate(
    (node: HTMLElement, { at, property }) => {
      const running = () =>
        node
          .getAnimations({ subtree: true })
          .filter((animation) => animation.playState === "running");

      for (let pending = running(); pending.length > 0; pending = running()) {
        for (const animation of pending) {
          if (
            "transitionProperty" in animation &&
            animation.transitionProperty === property
          ) {
            animation.pause();
            animation.currentTime = at;
          } else {
            animation.finish();
          }
        }
      }
    },
    { at: ms, property: HOLD_PROPERTY },
  );
}

async function holdFill(
  button: Locator,
): Promise<{ progress: string; paused: boolean }> {
  return button.evaluate(
    (node: HTMLElement, property) => ({
      progress: getComputedStyle(node).getPropertyValue(property),
      paused: node
        .getAnimations()
        .some(
          (animation) =>
            "transitionProperty" in animation &&
            animation.transitionProperty === property &&
            animation.playState === "paused",
        ),
    }),
    HOLD_PROPERTY,
  );
}

async function finiteAnimationsRunning(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation.playState === "running" &&
            animation.effect?.getComputedTiming().endTime !== Infinity,
        ).length,
  );
}

const BEATS = [
  [600, "rise"],
  [1400, "seal"],
  [2100, "eve"],
  [2500, "strike"],
  [3300, "turn"],
  [4300, "verdict"],
  [5600, "end"],
] as const;

const STEP = 100;

async function over(page: Page, reason: string): Promise<void> {
  const verdict = page.locator("[data-verdict]");

  await expect(verdict).toHaveAttribute("data-reason", reason, STAGE_TIMEOUT);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            done();
          });
        });
      }),
  );
  await expect(verdict).toHaveAttribute("data-motion", "still", STAGE_TIMEOUT);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("[data-roles] [data-side]")).toHaveCount(2);
  await expect(page.locator("[data-tag] [data-role]")).toHaveCount(5);
}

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

async function endTable(browser: Browser, viewport: Viewport) {
  const full = capturer(viewport.width, false);
  const still = capturer(viewport.width, true);

  const both = async (page: Page, name: string) => {
    await still(page, name);
    await full(page, name);
  };

  const table = await questTableKeeping(
    browser,
    { viewport, deviceScaleFactor: viewport.width < 600 ? 2 : 1 },
    () => false,
  );
  const { code, seats, act, now, voteOn, confirmAll } = table;

  const withRole = (role: string) => {
    const seat = seats.find((s) => roleOf(s) === role);

    if (!seat) {
      throw new Error(`Nobody is ${role}`);
    }

    return seat;
  };

  const goods = () =>
    seats.filter((s) => ["merlin", "servant"].includes(roleOf(s)));

  const [host] = seats;
  const guest = seats.find((s) => s.good && s.role !== "merlin" && s !== host);

  if (!host || !guest) {
    throw new Error("A host and a Good guest");
  }

  const open = async (seat: Seat, step: string) => {
    const page = await openGamePage(seat, code);

    await expect(page.locator(`main[data-step='${step}']`)).toBeVisible(
      STAGE_TIMEOUT,
    );

    return page;
  };

  const phase = async (name: string) => {
    await expect
      .poll(async () => (await now()).phase?.name, STAGE_TIMEOUT)
      .toBe(name);
  };

  const quests = async (teams: Array<Array<Seat>>) => {
    for (const team of teams) {
      await voteOn(team, "approve");

      for (const seat of team) {
        const evil = ["assassin", "minion"].includes(roleOf(seat));

        await act(seat, {
          type: "play_card",
          card: evil ? "fail" : "success",
        });
      }
    }
  };

  const goodTeams = () => {
    const [g1, g2, g3] = goods();

    if (!g1 || !g2 || !g3) {
      throw new Error("Three Good players");
    }

    return [
      [g1, g2],
      [g1, g2, g3],
      [g1, g2],
    ];
  };

  const ending = async (reason: string, first: string, second: string) => {
    await phase("game_over");
    const hostPage = await open(host, "game_over");

    await over(hostPage, reason);
    await both(hostPage, first);
    await hostPage.close();
    const guestPage = await open(guest, "game_over");

    await over(guestPage, reason);
    await both(guestPage, second);

    return guestPage;
  };

  return {
    code,
    host,
    guest,
    act,
    now,
    voteOn,
    confirmAll,
    withRole,
    goods,
    open,
    phase,
    quests,
    goodTeams,
    ending,
    both,
    still,
    full,
  };
}

for (const viewport of VIEWPORTS) {
  test.describe(`end ${viewport.width}`, { tag: "@4c-end" }, () => {
    test("4c the Assassin chooses, Merlin survives, then back to lobby", async ({
      browser,
    }) => {
      test.setTimeout(600_000);
      const t = await endTable(browser, viewport);
      const { code, guest, now, both, still, full } = t;

      await t.confirmAll();
      await t.quests(t.goodTeams());
      await t.phase("assassination");

      const killer = t.withRole("assassin");
      const hit = await killer.context.newPage();
      let holdBack = false;

      await hit.routeWebSocket(/\/api\/socket\//, (socket) => {
        const server = socket.connectToServer();

        socket.onMessage((message) => {
          if (!(holdBack && String(message).includes('"assassinate"'))) {
            server.send(message);
          }
        });
      });
      await hit.goto(`/room/${code}`);
      await expect(hit.locator("main[data-step='assassination']")).toBeVisible(
        STAGE_TIMEOUT,
      );

      const candidates = round(hit).getByRole("list", { name: "Candidates" });
      const merlin = t.withRole("merlin");
      const wrong = t.goods().find((s) => s !== merlin);

      if (!wrong) {
        throw new Error("A Good player who is not Merlin");
      }

      await expect(candidates.getByRole("button")).toHaveCount(3);
      await both(hit, "29-end-assassin-role-none");

      await candidates.getByRole("button", { name: wrong.name }).click();
      await expect(
        candidates.getByRole("button", { name: wrong.name }),
      ).toHaveAttribute("aria-pressed", "true");
      await both(hit, "30-end-assassin-role-picked");

      const name = round(hit).getByRole("button", {
        name: `Name ${wrong.name} as Merlin`,
      });
      const box = await name.boundingBox();

      if (!box) {
        throw new Error("No Name button");
      }

      holdBack = true;
      await hit.clock.install();

      for (const capture of [still, full]) {
        if (capture === full) {
          await hit.emulateMedia({ reducedMotion: "no-preference" });
          await expect.poll(() => finiteAnimationsRunning(hit)).toBe(0);
        }

        await holdClock(hit);

        try {
          await freezeHoldFillAt(name, HALF_HOLD_MS);
          await hit.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await hit.mouse.down();
          await expect(name).toHaveAttribute("data-holding", "", STAGE_TIMEOUT);
          await hit.clock.fastForward(HALF_HOLD_MS);
          await settleHoldButton(name, HALF_HOLD_MS);

          if (capture === still) {
            await expect(name).toContainText("Hold… 50%");
          } else {
            await expect
              .poll(() => holdFill(name))
              .toEqual({ progress: "50%", paused: true });
          }

          await capture(hit, "31-end-assassin-role-hold", async () => {});
          await expect(name).toHaveAttribute("data-holding", "");
        } finally {
          try {
            await hit.mouse.up();
          } finally {
            await releaseClock(hit);
          }
        }

        await expect(name).toBeVisible(STAGE_TIMEOUT);
        await expect(name).not.toHaveAttribute("data-holding");
      }

      holdBack = false;
      await hit.close();

      expect((await now()).phase?.name).toBe("assassination");

      const guestPage = await t.open(guest, "assassination");

      await both(guestPage, "32-end-assassination-good");

      const allyPage = await t.open(t.withRole("minion"), "assassination");

      await both(allyPage, "33-end-assassination-ally");
      await allyPage.close();
      await guestPage.close();

      const hostPage = await t.open(t.host, "assassination");
      const watcher = await t.open(guest, "assassination");

      await t.act(killer, {
        type: "assassinate",
        targetId: wrong.id,
      });
      await over(hostPage, "merlin_survived");
      await over(watcher, "merlin_survived");
      await both(hostPage, "34-end-merlin-survived-host");
      await both(watcher, "35-end-merlin-survived-guest");

      await watcher.reload();
      await over(watcher, "merlin_survived");
      await both(watcher, "36-end-reload");

      await round(hostPage)
        .getByRole("button", { name: "Back to lobby" })
        .click();

      for (const page of [hostPage, watcher]) {
        await expect(page.locator("[data-stage-host]")).toHaveAttribute(
          "data-stage",
          "lobby",
          STAGE_TIMEOUT,
        );
      }

      await both(hostPage, "37-end-lobby-reset-host");
      await both(watcher, "38-end-lobby-reset-guest");
    });

    test("4c the ending plays with Skip, then lands with no replay", async ({
      browser,
    }) => {
      test.setTimeout(600_000);
      const { page } = await newPlayer(browser, {
        viewport,
        deviceScaleFactor: viewport.width < 600 ? 2 : 1,
        reducedMotion: "no-preference",
      });
      const full = capturer(viewport.width, false);
      const still = capturer(viewport.width, true);
      const replay = round(page).getByRole("button", { name: /replay/i });

      await startEnding(page, "miss", true);
      await page.clock.fastForward(1000);
      await expect(
        round(page).getByRole("button", { name: "Skip" }),
      ).toBeVisible(STAGE_TIMEOUT);
      await full(page, "46-end-ending-opening-skip");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await round(page).getByRole("button", { name: "Skip" }).click();
      await expect(
        round(page).getByRole("button", { name: "Back to lobby" }),
      ).toBeVisible(STAGE_TIMEOUT);
      await expect(replay).toHaveCount(0);
      await still(page, "47-end-ending-skipped");
      await full(page, "47-end-ending-skipped");

      const reloaded = (
        await newPlayer(browser, {
          viewport,
          deviceScaleFactor: viewport.width < 600 ? 2 : 1,
          reducedMotion: "no-preference",
        })
      ).page;

      await mockedRoom(reloaded, endingView("miss", true), {
        clock: "frozen",
      });
      await reloaded.reload();
      await expect(reloaded.locator("[data-stage-host] canvas")).toBeVisible(
        STAGE_TIMEOUT,
      );

      for (let at = 0; at < 4000; at += STEP) {
        await reloaded.clock.fastForward(STEP);
      }

      await expect(
        round(reloaded).getByRole("button", { name: "Back to lobby" }),
      ).toBeVisible(STAGE_TIMEOUT);
      await expect(reloaded.locator("[data-verdict]")).toHaveAttribute(
        "data-verdict",
        "good",
      );
      await expect(
        round(reloaded).getByRole("button", { name: /replay/i }),
      ).toHaveCount(0);
      await still(reloaded, "47-end-ending-reloaded");
      await full(reloaded, "47-end-ending-reloaded");
    });
  });

  test.describe(`end ${viewport.width}`, { tag: "@4c-end-more" }, () => {
    test("4c the Assassin names Merlin", async ({ browser }) => {
      test.setTimeout(600_000);
      const t = await endTable(browser, viewport);

      await t.confirmAll();
      await t.quests(t.goodTeams());
      await t.phase("assassination");
      await t.act(t.withRole("assassin"), {
        type: "assassinate",
        targetId: t.withRole("merlin").id,
      });
      await t.ending(
        "merlin_assassinated",
        "39-end-merlin-assassinated-host",
        "40-end-merlin-assassinated-guest",
      );
    });

    test("4c three quests fail", async ({ browser }) => {
      test.setTimeout(600_000);
      const t = await endTable(browser, viewport);
      const evil = t.withRole("assassin");
      const [g1, g2] = t.goods();

      if (!g1 || !g2) {
        throw new Error("Two Good players");
      }

      await t.confirmAll();
      await t.quests([
        [evil, g1],
        [evil, g1, g2],
        [evil, g1],
      ]);
      await t.ending(
        "three_quests_failed",
        "41-end-three-fails-host",
        "42-end-three-fails-guest",
      );
    });

    test("4c a seat on the last quest result when the host resets", async ({
      browser,
    }) => {
      test.setTimeout(600_000);
      const t = await endTable(browser, viewport);
      const evil = t.withRole("assassin");
      const [g1, g2] = t.goods();

      if (!g1 || !g2) {
        throw new Error("Two Good players");
      }

      await t.confirmAll();
      await t.quests([
        [evil, g1],
        [evil, g1, g2],
      ]);

      const { context, page: late } = await newPlayer(browser, {
        viewport,
        deviceScaleFactor: viewport.width < 600 ? 2 : 1,
        reducedMotion: "no-preference",
        storageState: await t.guest.context.storageState(),
        recordVideo: { dir: test.info().outputPath("raw"), size: viewport },
      });

      await late.goto(`/room/${t.code}`);
      await expect(late.locator("main[data-step='team_building']")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await onStage(late, "table");
      await holdClock(late);
      await t.quests([[evil, g1]]);
      await t.phase("game_over");

      await expect(late.locator("[data-vote-reveal]")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await late.clock.fastForward(5000);
      await expect(late.locator("[data-vote-reveal]")).toHaveCount(0);
      await expect(late.locator("[data-quest-reveal]")).toBeVisible(
        STAGE_TIMEOUT,
      );

      const reset = await sendRequest(t.host.held, t.code, "room:reset", null);

      expect(reset.result?.ok, JSON.stringify(reset.result)).toBe(true);
      await expect
        .poll(() => t.guest.views.at(-1)?.stage, STAGE_TIMEOUT)
        .toBe("lobby");
      await expect(late.locator("[data-quest-reveal]")).toBeVisible();
      await releaseClock(late);
      await continueFrom(late, "[data-quest-reveal]");

      const verdict = late.locator("[data-verdict]");

      await expect(verdict).toHaveAttribute(
        "data-reason",
        "three_quests_failed",
        STAGE_TIMEOUT,
      );
      await expect(verdict).toHaveAttribute(
        "data-motion",
        "still",
        STAGE_TIMEOUT,
      );
      await expect(late.locator("[data-tag] [data-role]")).toHaveCount(5);
      await expect(round(late).locator("[data-waiting]")).toHaveText(
        `${t.host.name} took everyone back to the lobby.`,
      );
      await drawFrames(late, 90);
      await late.emulateMedia({ reducedMotion: "reduce" });
      await t.both(late, "43-end-reset-late-seat");
      await late.emulateMedia({ reducedMotion: "no-preference" });
      await round(late).getByRole("button", { name: "Back to lobby" }).click();
      await expect(late.locator("[data-stage-host]")).toHaveAttribute(
        "data-stage",
        "lobby",
        STAGE_TIMEOUT,
      );
      await expect(late.getByRole("heading", { level: 1 })).toHaveText(
        "Gather at the fire",
      );

      const video = late.video();

      await context.close();

      if (video && viewport.width < 600) {
        renameSync(await video.path(), test.info().outputPath("video.webm"));
      }
    });

    test("4c five rejections, then the host leaves", async ({ browser }) => {
      test.setTimeout(600_000);
      const t = await endTable(browser, viewport);

      const hosting = await handOverEarly(t.guest.context);

      await t.confirmAll();

      for (let count = 0; count < 5; count++) {
        await t.voteOn(t.goodTeams()[0] ?? [], "reject");
      }

      const watcher = await t.ending(
        "five_rejections",
        "43-end-five-rejections-host",
        "44-end-five-rejections-guest",
      );

      await t.host.held.close();
      await expect.poll(hosting.hostAway, STAGE_TIMEOUT).toBe(true);
      const toast = hosting.handOver();
      const notice = watcher.getByTestId("notice");

      await expect(notice).toHaveText(toast, STAGE_TIMEOUT);
      await notice.evaluate((node) => {
        for (const animation of node.getAnimations()) {
          animation.pause();
        }
      });
      await t.both(watcher, "45-end-host-away");
    });
  });

  test.describe(`charm ${viewport.width}`, { tag: "@4c-charm" }, () => {
    test.describe.configure({ mode: "default" });

    for (const outcome of ["hit", "miss"] as const) {
      test(`4c the charm ${outcome}`, async ({ browser }) => {
        test.setTimeout(600_000);

        if (viewport.width < 600) {
          await filmEnding(browser, viewport, outcome);
        }

        const { page } = await newPlayer(browser, {
          viewport,
          deviceScaleFactor: viewport.width < 600 ? 2 : 1,
          reducedMotion: "no-preference",
        });
        const frame = frameCapturer(viewport.width);

        await startEnding(page, outcome, true);
        await expect(
          round(page).getByRole("button", { name: "Skip" }),
        ).toBeVisible(STAGE_TIMEOUT);

        let at = 0;

        for (const [index, [beat, label]] of BEATS.entries()) {
          for (; at < beat; at += STEP) {
            await page.clock.fastForward(STEP);
            await finishDrawing(page);
          }

          await frame(page, `48-end-charm-${outcome}-${index + 1}-${label}`);
        }

        await expect(
          round(page).getByRole("button", { name: "Back to lobby" }),
        ).toBeVisible(STAGE_TIMEOUT);
        await expect(
          round(page).getByRole("button", { name: /replay/i }),
        ).toHaveCount(0);
      });
    }
  });
}

const stateMessage = z.object({
  type: z.literal("state"),
  view: z.custom<RoomView>(
    (value) =>
      typeof value === "object" &&
      value !== null &&
      "players" in value &&
      "you" in value,
  ),
});

interface HandOver {
  fromId: string;
  to: { id: string; name: string };
}

function nextHost(view: RoomView): HandOver | null {
  const from = view.players.findIndex((p) => p.isHost);
  const fromSeat = view.players[from];
  const others = [
    ...view.players.slice(from + 1),
    ...view.players.slice(0, from),
  ];
  const to = others.find((p) => p.connected) ?? others[0];

  return fromSeat && to
    ? { fromId: fromSeat.id, to: { id: to.id, name: to.name } }
    : null;
}

function handedOver(view: RoomView, handOver: HandOver): RoomView {
  const next = structuredClone(view);

  for (const player of next.players) {
    player.isHost = player.id === handOver.to.id;
  }

  next.you.isHost = next.you.id === handOver.to.id;

  return next;
}

async function handOverEarly(context: BrowserContext): Promise<{
  hostAway: () => boolean;
  handOver: () => string;
}> {
  const sockets: Array<{
    send: (message: string) => void;
    last: RoomView | null;
  }> = [];
  let handed: HandOver | null = null;

  const deliver = (
    page: (typeof sockets)[number],
    message: string,
    view: RoomView,
  ) => {
    const stillOld =
      handed !== null &&
      view.players.find((p) => p.isHost)?.id === handed.fromId;

    page.send(
      handed && stillOld
        ? JSON.stringify({ type: "state", view: handedOver(view, handed) })
        : message,
    );
  };

  await context.routeWebSocket(/\/api\/socket\//, (socket) => {
    const server = socket.connectToServer();
    const page: (typeof sockets)[number] = {
      send: (message) => socket.send(message),
      last: null,
    };

    sockets.push(page);
    server.onMessage((message) => {
      const parsed =
        typeof message === "string" && message.startsWith("{")
          ? stateMessage.safeParse(JSON.parse(message))
          : null;

      if (typeof message !== "string" || !parsed?.success) {
        socket.send(message);

        return;
      }

      page.last = parsed.data.view;
      deliver(page, message, parsed.data.view);
    });
  });

  const last = () => sockets.findLast((page) => page.last)?.last ?? null;

  return {
    hostAway: () =>
      sockets.some(
        (page) => page.last?.players.find((p) => p.isHost)?.connected === false,
      ),
    handOver: () => {
      const view = last();
      const plan = view ? nextHost(view) : null;

      if (!view || !plan) {
        throw new Error("A room view with a host to hand over from");
      }

      handed = plan;

      for (const page of sockets) {
        if (page.last) {
          deliver(
            page,
            JSON.stringify({ type: "state", view: page.last }),
            page.last,
          );
        }
      }

      return plan.to.id === view.you.id
        ? "You are now the host"
        : `${plan.to.name} is now the host`;
    },
  };
}

async function finishDrawing(page: Page): Promise<void> {
  await page.evaluate(() => {
    document
      .querySelector<HTMLCanvasElement>("[data-stage-host] canvas")
      ?.getContext("webgl2")
      ?.finish();
  });
}

async function filmEnding(
  browser: Browser,
  viewport: Viewport,
  outcome: "hit" | "miss",
): Promise<void> {
  const { context, page } = await newPlayer(browser, {
    viewport,
    deviceScaleFactor: 2,
    reducedMotion: "no-preference",
    recordVideo: { dir: test.info().outputPath("raw"), size: viewport },
  });

  await startEnding(page, outcome, true);
  await releaseClock(page);
  await expect(page.locator("[data-verdict]")).toHaveAttribute(
    "data-verdict",
    outcome === "hit" ? "evil" : "good",
    { timeout: 30_000 },
  );
  await expect(
    round(page).getByRole("button", { name: "Back to lobby" }),
  ).toBeVisible({ timeout: 30_000 });
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        let drawn = 0;

        const tick = () => {
          drawn += 1;

          if (drawn >= 90) {
            done();
          } else {
            requestAnimationFrame(tick);
          }
        };

        requestAnimationFrame(tick);
      }),
  );

  const video = page.video();

  await context.close();

  if (video) {
    renameSync(await video.path(), test.info().outputPath("video.webm"));
  }
}
