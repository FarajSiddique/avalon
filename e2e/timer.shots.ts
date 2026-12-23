import { mkdirSync, renameSync } from "node:fs";
import path from "node:path";
import {
  expect,
  test,
  type Browser,
  type Page,
  type Video,
} from "@playwright/test";
import { REVEAL_GRACE_MS, type TurnTimer } from "../src/shared/constants";
import type { GameView, PlayerId, TurnTimeout } from "../src/shared/views";
import {
  RESULT_TIMELINE,
  REVEAL_TIMELINE,
} from "../src/components/table/timelines";
import { capturer, NAMES, VIEWPORTS } from "./game-capture";
import { ladyTable, openSection } from "./lady-table";
import {
  closePlayers,
  confirmAll,
  createRoom,
  currentView,
  type HeldPlayer,
  holdClock,
  joinRoom,
  newPlayer,
  onStage,
  passReveal,
  releaseClock,
  sendRequest,
  type SentView,
  STAGE_TIMEOUT,
  startHeldGame,
} from "./room-helpers";

test.afterEach(closePlayers);

test.describe.configure({ mode: "default" });

const CLIPS = path.join(
  import.meta.dirname,
  "..",
  "docs",
  "design",
  "screenshots",
  "game",
);

const [PHONE] = VIEWPORTS;

const TIMEOUT_WAIT = { timeout: 150_000 };
const CLOCK_STEP_MS = 10_000;
const CLIP_COUNTDOWN_MS = 17_000;
const PAUSE_LEAD_MS = 250;
const TURN_SECONDS = 120;
const QUEST_SECONDS = 18;
const NOTICE_SECONDS = 60;
const CLIP_SECONDS = 30;
const NOTICE_HOLD_MS = 2500;
const SERVER_SECONDS = { 30: 90, 60: 120 } as const;

type Viewport = (typeof VIEWPORTS)[number];

type Seconds = Exclude<TurnTimer, null>;

interface ShownTimer {
  shown: Seconds;
  server: Seconds;
}

interface StandIn {
  timeout: TurnTimeout;
  done: (view: GameView) => boolean;
  rejected?: number;
}

interface StateMessage {
  type: "state";
  view: GameView;
}

function isGameState(message: unknown): message is StateMessage {
  return (
    typeof message === "object" &&
    message !== null &&
    "type" in message &&
    message.type === "state" &&
    "view" in message &&
    typeof message.view === "object" &&
    message.view !== null &&
    "stage" in message.view &&
    message.view.stage === "game"
  );
}

interface ExpectedTurn {
  phase: string;
  questIndex: number;
  actorId: PlayerId;
}

interface FoundTurn {
  turn?: ServerTurn;
}

interface ServerTurn {
  questIndex: number;
  proposals: number;
  ladyLog: number;
}

function actorOf(view: SentView): string | undefined {
  return (
    (view.phase?.name === "lady" ? view.ladyHolderId : view.leaderId) ??
    undefined
  );
}

function serverTurn(view: SentView | null, expected: ExpectedTurn): ServerTurn {
  if (!view) {
    throw new Error("The server sent no view");
  }

  if ((view.timeouts?.length ?? 0) > 0) {
    throw new Error(
      `A real turn timeout fired before the stand-in: ${JSON.stringify(view.timeouts)}`,
    );
  }

  const seen = {
    phase: view.phase?.name,
    questIndex: view.questIndex,
    actorId: actorOf(view),
  };

  if (
    seen.phase !== expected.phase ||
    seen.questIndex !== expected.questIndex ||
    seen.actorId !== expected.actorId
  ) {
    throw new Error(
      `Expected the turn ${JSON.stringify(expected)}, the server is on ${JSON.stringify(seen)}`,
    );
  }

  return {
    questIndex: expected.questIndex,
    proposals: view.proposals?.length ?? 0,
    ladyLog: view.ladyLog?.length ?? 0,
  };
}

async function confirmedTurn(
  read: () => Promise<SentView | null>,
  expected: ExpectedTurn,
): Promise<ServerTurn> {
  const found: FoundTurn = {};

  await expect(async () => {
    found.turn = serverTurn(await read(), expected);
  }).toPass(STAGE_TIMEOUT);

  if (!found.turn) {
    throw new Error("No confirmed turn");
  }

  return found.turn;
}

function timeoutStandIns(timer?: ShownTimer) {
  const lag = timer ? (timer.server - timer.shown) * 1000 : 0;
  const standIns: Array<StandIn> = [];
  const graced = new Set<number>();
  let ahead: { endsAt: number; ms: number } | null = null;

  const reshape = (view: GameView): GameView | null => {
    if (view.timeouts.length > 0) {
      return null;
    }

    const done = standIns.filter((s) => s.done(view));
    const voting = standIns.some(
      (s) => s.rejected !== undefined && !s.done(view),
    );

    if (voting && view.phase.name === "team_vote") {
      return null;
    }

    const rejected = new Set(
      done.flatMap((s) => (s.rejected === undefined ? [] : [s.rejected])),
    );

    if (
      view.turn &&
      view.phase.name === "team_building" &&
      rejected.has(view.proposals.length - 1)
    ) {
      graced.add(view.turn.endsAt);
    }

    const skip = ahead && view.turn?.endsAt === ahead.endsAt ? ahead.ms : 0;
    const turn = view.turn && {
      endsAt:
        view.turn.endsAt -
        lag -
        (graced.has(view.turn.endsAt) ? REVEAL_GRACE_MS : 0),
      serverNow: view.turn.serverNow + skip,
    };

    return {
      ...view,
      settings: timer
        ? { ...view.settings, turnTimer: timer.shown }
        : view.settings,
      turn,
      proposals: view.proposals.filter((_, i) => !rejected.has(i)),
      timeouts: done.map((s) => s.timeout),
    };
  };

  return {
    reshape,
    countDownFrom: (
      turn: { endsAt: number; serverNow: number },
      leftMs: number,
    ) => {
      ahead = {
        endsAt: turn.endsAt,
        ms: Math.max(0, turn.endsAt - lag - turn.serverNow - leftMs),
      };
    },
    lead: (on: ServerTurn, fromId: PlayerId, toId: PlayerId) => {
      const { questIndex } = on;
      const rejected = on.proposals;

      standIns.push({
        timeout: { kind: "lead", questIndex, fromId, toId },
        done: (view) =>
          view.proposals.length > rejected &&
          view.proposals[rejected]?.questIndex === questIndex,
        rejected,
      });
    },
    vote: (on: ServerTurn, playerIds: Array<PlayerId>) => {
      const { questIndex, proposals } = on;

      standIns.push({
        timeout: { kind: "vote", questIndex, playerIds },
        done: (view) =>
          view.proposals.length > proposals &&
          view.proposals[proposals]?.questIndex === questIndex,
      });
    },
    quest: (on: ServerTurn) => {
      const { questIndex } = on;

      standIns.push({
        timeout: { kind: "quest", questIndex },
        done: (view) => {
          const status = view.quests[questIndex]?.status;

          return status === "success" || status === "fail";
        },
      });
    },
    lady: (on: ServerTurn, fromId: PlayerId, toId: PlayerId) => {
      const { questIndex, ladyLog } = on;

      standIns.push({
        timeout: { kind: "lady", questIndex, fromId, toId },
        done: (view) =>
          view.ladyLog.length > ladyLog &&
          view.ladyLog[ladyLog]?.holderId === fromId,
      });
    },
  };
}

type StandIns = ReturnType<typeof timeoutStandIns>;

const pongs = new WeakMap<Page, () => void>();
const shownViews = new WeakMap<Page, GameView>();
const pinnedViews = new WeakSet<Page>();
const heldStates = new WeakMap<Page, StateMessage>();
const forwarders = new WeakMap<Page, (message: StateMessage) => void>();
const realTimeouts = new WeakMap<Page, Array<TurnTimeout>>();

function expectNoRealTimeout(page: Page): void {
  const seen = realTimeouts.get(page);

  if (seen) {
    throw new Error(
      `A real turn timeout reached the page before its view was pinned: ${JSON.stringify(seen)}`,
    );
  }
}

function keepView(page: Page): void {
  expectNoRealTimeout(page);
  pinnedViews.add(page);
}

async function pinView(page: Page): Promise<void> {
  keepView(page);
  await pauseSoon(page);
}

async function releaseView(page: Page): Promise<void> {
  pinnedViews.delete(page);
  const held = heldStates.get(page);

  heldStates.delete(page);

  if (held) {
    forwarders.get(page)?.(held);
  }

  await releaseClock(page);
}

async function endingPlayed(page: Page): Promise<void> {
  await expect(page.locator("[data-verdict]")).toHaveAttribute(
    "data-motion",
    "still",
    TIMEOUT_WAIT,
  );
  await expect(page.locator("[data-verdict-line]")).toBeVisible();
  await expect(page.locator("[data-roles]")).toBeVisible();
}

function shownOn(page: Page) {
  const view = shownViews.get(page);

  return {
    leaderId: view?.leaderId,
    rejections: view?.rejections,
    proposals: view?.proposals.map((p) => p.questIndex),
    timeouts: view?.timeouts.map((t) => `${t.kind} ${t.questIndex}`),
  };
}

async function shaped(page: Page, standIns: StandIns): Promise<void> {
  await page.routeWebSocket(/\/api\/socket\//, (socket) => {
    const server = socket.connectToServer();

    const forward = (message: StateMessage) => {
      if (message.view.timeouts.length > 0) {
        realTimeouts.set(page, message.view.timeouts);
      }

      const view = standIns.reshape(message.view);

      if (view) {
        shownViews.set(page, view);
        socket.send(JSON.stringify({ ...message, view }));
      }
    };

    pongs.set(page, () => socket.send("pong"));
    forwarders.set(page, forward);
    socket.onMessage((message) => server.send(message));
    server.onMessage((message) => {
      const text = String(message);

      if (text === "pong") {
        socket.send(text);

        return;
      }

      const parsed: unknown = JSON.parse(text);

      if (!isGameState(parsed)) {
        socket.send(text);

        return;
      }

      if (pinnedViews.has(page)) {
        heldStates.set(page, parsed);

        return;
      }

      forward(parsed);
    });
  });
}

function sizeFor(viewport: Viewport) {
  return {
    viewport,
    deviceScaleFactor: viewport.width < 600 ? 2 : 1,
    reducedMotion: "reduce",
  } as const;
}

function capturesFor(viewport: Viewport) {
  const full = capturer(viewport.width, false);
  const still = capturer(viewport.width, true);

  return async (
    page: Page,
    name: string,
    settle?: (page: Page) => Promise<void>,
  ) => {
    expectNoRealTimeout(page);
    await still(page, name);

    if (!settle) {
      await full(page, name);

      return;
    }

    const switched = await page.evaluateHandle(() => {
      const seen = { change: false };

      window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener(
        "change",
        () => {
          seen.change = true;
        },
        { once: true },
      );

      return seen;
    });

    await full(page, name, async () => {
      await page.waitForFunction((seen) => seen.change, switched, {
        polling: "raf",
        ...STAGE_TIMEOUT,
      });
      await settle(page);
    });
  };
}

function secondsOf(clock: string): number {
  const [minutes, seconds] = clock.split(":").map(Number);

  return (minutes ?? 0) * 60 + (seconds ?? 0);
}

async function shownSeconds(page: Page): Promise<number> {
  return secondsOf(
    await page.getByRole("timer").locator("[data-timer-clock]").innerText(),
  );
}

async function pauseSoon(page: Page): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    const now = await page.evaluate(() => Date.now());

    try {
      await page.clock.pauseAt(now + PAUSE_LEAD_MS);

      return;
    } catch (error) {
      if (attempt >= 3 || !String(error).includes("to the past")) {
        throw error;
      }
    }
  }
}

async function pin(page: Page, seconds: number): Promise<void> {
  await expect(page.getByRole("timer")).toBeVisible();
  await pauseSoon(page);
  await page.clock.fastForward(250);
  const shown = await shownSeconds(page);

  let last = shown;

  for (let step = 0; last !== seconds; step += 1) {
    if (last < seconds || step > 40) {
      throw new Error(
        `The timer never settled on ${seconds}s: it shows ${last}s after ${shown}s`,
      );
    }

    const advance = last - seconds > 1 ? (last - seconds - 1) * 1000 : 250;

    pongs.get(page)?.();
    await page.clock.fastForward(Math.min(advance, CLOCK_STEP_MS));
    last = await shownSeconds(page);
  }
}

async function hold(
  pages: ReadonlyArray<Page>,
  seconds: number,
): Promise<void> {
  for (const page of pages) {
    await expect(page.getByRole("timer")).toBeVisible();
    await releaseClock(page);
  }

  const shown = await Promise.all(pages.map(shownSeconds));
  const lowest = Math.min(...shown);

  if (lowest < seconds) {
    throw new Error(`A timer already shows ${lowest}s, below ${seconds}s`);
  }

  for (const page of pages) {
    await pauseSoon(page);
  }
}

async function pinnedShot(
  capture: (page: Page, name: string) => Promise<void>,
  page: Page,
  seconds: number,
  name: string,
): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    await pin(page, seconds);
    await capture(page, name);

    if ((await shownSeconds(page)) === seconds) {
      return;
    }

    if (attempt >= 3) {
      throw new Error(`A new view moved the timer during ${name}`);
    }
  }
}

async function openClocked(
  player: Pick<HeldPlayer, "context">,
  code: string,
  standIns: StandIns,
): Promise<Page> {
  const page = await player.context.newPage();

  await shaped(page, standIns);
  await page.clock.install();
  await page.goto(`/room/${code}`);
  await onStage(page);

  return page;
}

async function timedGame(
  browser: Browser,
  seconds: Seconds,
  viewport: Viewport,
  server: Seconds = seconds,
) {
  const table = await startHeldGame(
    browser,
    NAMES,
    sizeFor(viewport),
    async (host) => {
      const code = new URL(host.url()).pathname.split("/").at(-1) ?? "";
      const sent = await sendRequest(host, code, "lobby:settings", {
        optionalRoles: [],
        ladyOfTheLake: false,
        turnTimer: server,
      });

      expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
    },
  );
  const { code, players } = table;

  await table.hostPage.close();
  const first = await currentView(players[0]?.held ?? table.hostPage, code);

  if (!first?.leaderId) {
    throw new Error("No leader");
  }

  const ids = new Map<string, HeldPlayer>();

  for (const player of players) {
    await expect.poll(() => player.views.at(-1)?.you.id).toBeTruthy();
    ids.set(player.views.at(-1)?.you.id ?? "", player);
  }

  const seats = first.players.map((p) => p.id);
  const at = seats.indexOf(first.leaderId);
  const seat = (offset: number) => seats[(at + offset) % seats.length] ?? "";

  const playerAt = (offset: number) => {
    const player = ids.get(seat(offset));

    if (!player) {
      throw new Error(`No player ${offset} seats after the leader`);
    }

    return player;
  };

  const act = async (player: HeldPlayer, action: unknown) => {
    const sent = await sendRequest(player.held, code, "game:action", action);

    expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
  };

  const phase = async (name: string) => {
    await expect
      .poll(
        async () =>
          (await currentView(players[0]?.held ?? table.hostPage, code))?.phase
            ?.name,
        TIMEOUT_WAIT,
      )
      .toBe(name);
  };

  const read = () => currentView(players[0]?.held ?? table.hostPage, code);

  const turnOn = (phaseName: string, questIndex: number, actorId: string) =>
    confirmedTurn(read, { phase: phaseName, questIndex, actorId });

  const nameOf = (id: string) =>
    first.players.find((p) => p.id === id)?.name ?? id;

  const deadline = async () => {
    const view = await read();

    if (!view?.turn) {
      throw new Error("No turn is running");
    }

    return view.turn;
  };

  const standIns = timeoutStandIns({ shown: seconds, server });
  const open = (player: HeldPlayer) => openClocked(player, code, standIns);

  const rejectAll = async (leader: HeldPlayer, playerIds: Array<string>) => {
    await act(leader, { type: "propose_team", playerIds });

    for (const player of players) {
      await act(player, { type: "vote", vote: "reject" });
    }
  };

  return {
    table,
    code,
    players,
    seat,
    playerAt,
    act,
    phase,
    deadline,
    turnOn,
    nameOf,
    standIns,
    open,
    rejectAll,
  };
}

async function dismissRevealOn(page: Page): Promise<void> {
  for (let step = 0; step < 4; step += 1) {
    const reveal = page
      .locator("[data-vote-reveal], [data-quest-reveal]")
      .first();

    if ((await reveal.count()) === 0) {
      return;
    }

    const kind = await reveal.evaluate((element) =>
      element.hasAttribute("data-vote-reveal")
        ? "[data-vote-reveal]"
        : "[data-quest-reveal]",
    );

    await passReveal(page);
    await expect(page.locator(kind)).toHaveCount(0, STAGE_TIMEOUT);
  }
}

for (const viewport of VIEWPORTS) {
  test.describe(`timer ${viewport.width}`, () => {
    test("lady", { tag: "@7-timer" }, async ({ browser }) => {
      test.setTimeout(600_000);
      const capture = capturesFor(viewport);
      const timer = { shown: 60, server: SERVER_SECONDS[60] } as const;
      const t = await ladyTable(browser, sizeFor(viewport), () => false, {
        turnTimer: timer.server,
      });

      await t.confirmAll();
      await t.quest(0, 0);

      const holder = t.byId((await t.now()).ladyHolderId);
      const watcher = t.seats.find((s) => s.id !== holder.id);

      if (!watcher) {
        throw new Error("No other seat");
      }

      const standIns = timeoutStandIns(timer);

      const openShaped = async (seat: typeof holder) => {
        const page = await seat.context.newPage();

        await shaped(page, standIns);
        await page.clock.install();
        await page.goto(`/room/${t.code}`);
        await onStage(page);
        await expect(
          page.locator("main[data-step='team_building']"),
        ).toBeVisible(STAGE_TIMEOUT);

        return page;
      };

      const holderPage = await openShaped(holder);
      const watcherPage = await openShaped(watcher);

      await t.quest(1, 1);
      await t.phase("lady");

      for (const page of [holderPage, watcherPage]) {
        await expect(async () => {
          await dismissRevealOn(page);
          await expect(page.locator("main[data-step='lady']")).toBeVisible({
            timeout: 1000,
          });
        }).toPass(STAGE_TIMEOUT);
        await expect(page.getByRole("timer").first()).toBeVisible();
        keepView(page);
      }

      const [target] = await t.eligible();

      if (!target) {
        throw new Error("Nobody to examine");
      }

      standIns.lady(
        await confirmedTurn(t.now, {
          phase: "lady",
          questIndex: 2,
          actorId: holder.id,
        }),
        holder.id,
        target.id,
      );
      await t.act(holder, { type: "lady_examine", targetId: target.id });
      await t.phase("team_building");

      for (const page of [holderPage, watcherPage]) {
        await pinView(page);
      }

      await capture(holderPage, "timer-lady-holder");
      await capture(watcherPage, "timer-lady-other");
      await releaseView(watcherPage);

      const line = watcherPage.locator("[data-lady-line]");

      await expect(async () => {
        if (!(await line.isVisible())) {
          await dismissRevealOn(watcherPage);
        }

        await expect(line).toContainText("at random", { timeout: 1000 });
      }).toPass(STAGE_TIMEOUT);
      await pinView(watcherPage);
      await expect(line).toContainText("at random");
      await capture(watcherPage, "timer-lady-random");
    });

    test("lobby", { tag: "@7-timer" }, async ({ browser }) => {
      test.setTimeout(240_000);
      const capture = capturesFor(viewport);
      const host = await newPlayer(browser, sizeFor(viewport));
      const code = await createRoom(host.page, "Wren");
      const guest = await newPlayer(browser, sizeFor(viewport));

      await joinRoom(guest.page, code, "Ansel");
      const settings = host.page.getByRole("button", {
        name: /^Host settings/,
      });

      if ((await settings.getAttribute("aria-expanded")) !== "true") {
        await settings.click();
      }

      await expect(
        host.page.locator("[data-timer-choice] input").first(),
      ).toBeVisible();
      await capture(host.page, "timer-lobby-host-off");
      await host.page.locator("[data-timer-choice='60']").click();
      await expect(
        host.page.locator("[data-timer-choice='60'] input"),
      ).toBeChecked();
      await capture(host.page, "timer-lobby-host-60");
      await settings.click();
      await expect(settings).toHaveAttribute("aria-expanded", "false");
      await expect(settings).toContainText("60s turns");
      await capture(host.page, "timer-lobby-summary");
      await expect(guest.page.getByText(/60s turns/).first()).toBeVisible();
      await openSection(guest.page, /^Game settings/);
      await expect(
        guest.page.locator("[data-turn-timer-setting]"),
      ).toContainText("60 seconds");
      await capture(guest.page, "timer-lobby-guest-60");
    });

    test("turns", { tag: "@7-timer" }, async ({ browser }) => {
      test.setTimeout(900_000);
      const capture = capturesFor(viewport);
      const game = await timedGame(browser, TURN_SECONDS, viewport);
      const { playerAt, seat, act, phase } = game;
      const leader = playerAt(0);
      const nextLeader = playerAt(1);
      const partner = playerAt(2);
      const absent = playerAt(3);
      const team = [seat(1), seat(2)];

      const lead = await game.open(leader);
      const mate = await game.open(nextLeader);
      const watch = await game.open(absent);

      await confirmAll(
        game.table.asTable(),
        game.players.map((p) => p.held),
      );

      for (const page of [lead, mate, watch]) {
        await expect(
          page.locator("main[data-step='team_building']"),
        ).toBeVisible(STAGE_TIMEOUT);
      }

      await hold([lead, watch], 42);
      await pinnedShot(capture, lead, 42, "timer-lead-you");
      await pinnedShot(capture, watch, 42, "timer-lead-other");

      for (const page of [lead, watch]) {
        await releaseClock(page);
      }

      await act(leader, { type: "propose_team", playerIds: team });

      for (const page of [lead, mate, watch]) {
        await expect(page.locator("main[data-step='team_vote']")).toBeVisible(
          STAGE_TIMEOUT,
        );
      }

      for (const player of [leader, nextLeader, partner, playerAt(4)]) {
        await act(player, { type: "vote", vote: "approve" });
      }

      await expect(lead.getByRole("timer")).toBeVisible();
      await holdClock(mate);
      await hold([watch, lead], 37);
      await pinnedShot(capture, watch, 37, "timer-vote-you");
      await pinnedShot(capture, lead, 37, "timer-vote-done");
      await hold([watch, lead], 8);
      await pinnedShot(capture, watch, 8, "timer-last10-vote-you");
      await pinnedShot(capture, lead, 8, "timer-last10-other");
      await expect(
        watch.locator("[data-turn-timer='last']").first(),
      ).toBeAttached();
      await pinnedShot(capture, watch, 0, "timer-zero");

      for (const choice of await watch
        .locator("[data-vote-choices] button")
        .all()) {
        await expect(choice).toBeDisabled();
      }

      for (const page of [lead, mate, watch]) {
        await releaseClock(page);
      }

      await act(absent, { type: "vote", vote: "approve" });
      await phase("quest");
      await act(partner, { type: "play_card", card: "success" });

      for (const page of [mate, watch]) {
        await dismissRevealOn(page);
      }

      await expect(watch.locator("[data-cards-played]")).toHaveText(
        "1 of 2 cards played",
      );
      await hold([watch, mate], QUEST_SECONDS);
      await pinnedShot(capture, mate, QUEST_SECONDS, "timer-quest-you");
      await pinnedShot(capture, watch, QUEST_SECONDS, "timer-quest-other");
    });

    test("timeouts", { tag: "@7-timeout" }, async ({ browser }) => {
      test.setTimeout(600_000);
      const capture = capturesFor(viewport);
      const game = await timedGame(
        browser,
        NOTICE_SECONDS,
        viewport,
        SERVER_SECONDS[NOTICE_SECONDS],
      );
      const { playerAt, seat, act, phase } = game;
      const leader = playerAt(0);
      const nextLeader = playerAt(1);
      const partner = playerAt(2);
      const absent = playerAt(3);

      const lead = await game.open(leader);
      const mate = await game.open(nextLeader);
      const watch = await game.open(absent);

      await confirmAll(
        game.table.asTable(),
        game.players.map((p) => p.held),
      );

      for (const page of [lead, mate, watch]) {
        await expect(
          page.locator("main[data-step='team_building']"),
        ).toBeVisible(STAGE_TIMEOUT);
      }

      await act(leader, {
        type: "propose_team",
        playerIds: [seat(1), seat(2)],
      });

      for (const player of [leader, nextLeader, partner, playerAt(4)]) {
        await act(player, { type: "vote", vote: "approve" });
      }

      game.standIns.vote(await game.turnOn("team_vote", 0, seat(0)), [seat(3)]);
      await holdClock(lead);
      await act(absent, { type: "vote", vote: "approve" });
      await expect(lead.locator("[data-timeout-notice='vote']")).toBeVisible(
        TIMEOUT_WAIT,
      );
      await expect(lead.locator("[data-vote-reveal]")).toBeVisible();
      await lead.clock.fastForward(REVEAL_TIMELINE.end);
      await phase("quest");
      await act(partner, { type: "play_card", card: "success" });

      for (const page of [mate, watch]) {
        await dismissRevealOn(page);
      }

      await expect(
        lead.locator("[data-vote-reveal] [data-timed-out]"),
      ).toBeVisible();
      await expect(lead.locator("[data-tally]")).toBeVisible();
      await capture(lead, "timer-notice-vote");
      await releaseClock(lead);

      game.standIns.quest(await game.turnOn("quest", 0, seat(1)));
      await holdClock(watch);
      await act(nextLeader, { type: "play_card", card: "success" });
      await expect(watch.locator("[data-timeout-notice='quest']")).toBeVisible(
        TIMEOUT_WAIT,
      );
      await expect(watch.locator("[data-quest-reveal]")).toBeVisible(
        TIMEOUT_WAIT,
      );
      await watch.clock.fastForward(RESULT_TIMELINE.end);
      await expect(
        watch.locator("[data-quest-reveal] [data-score]"),
      ).toBeVisible(TIMEOUT_WAIT);
      await expect(watch.locator("[data-quest-reveal]")).toHaveAttribute(
        "data-motion",
        "still",
        TIMEOUT_WAIT,
      );
      await capture(watch, "timer-notice-quest", async (page) => {
        await expect(page.locator("[data-quest-reveal]")).toHaveAttribute(
          "data-motion",
          "still",
          TIMEOUT_WAIT,
        );
      });
      await releaseClock(watch);

      await phase("team_building");

      for (const page of [mate, watch]) {
        await dismissRevealOn(page);
      }

      game.standIns.lead(
        await game.turnOn("team_building", 1, seat(1)),
        seat(1),
        seat(2),
      );
      await game.rejectAll(nextLeader, [seat(1), seat(2), seat(3)]);
      await expect(mate.locator("[data-timeout-notice='lead']")).toBeVisible(
        TIMEOUT_WAIT,
      );
      await expect(watch.locator("[data-timeout-notice='lead']")).toBeVisible();

      for (const page of [mate, watch]) {
        await pinView(page);
      }

      const passedOn = async (page: Page) => {
        expect(shownOn(page)).toEqual({
          leaderId: seat(2),
          rejections: 1,
          proposals: [0],
          timeouts: ["vote 0", "quest 0", "lead 1"],
        });
        const notice = page.locator("[data-timeout-notice='lead']");

        await expect(notice).toContainText(
          `lead passed to ${game.nameOf(seat(2))}.`,
        );
        await expect(notice).toContainText("(1 of 5)");
      };

      await passedOn(mate);
      await capture(mate, "timer-notice-lead-you");
      await passedOn(watch);
      await capture(watch, "timer-notice-lead");
      await lead.close();
      await mate.close();

      await openSection(watch, /^Vote history/);
      const section = watch.locator("section[aria-label='Vote history']");

      await expect(section.locator("[data-timed-out]").first()).toBeVisible(
        STAGE_TIMEOUT,
      );
      await expect(section).toContainText("ran out of time");
      await expect(section.locator("ol > li")).toHaveCount(2);
      await expect(section.locator("ol > li").first()).toContainText(
        `Quest 2 · ${game.nameOf(seat(1))}`,
      );
      await expect(section.locator("ol > li").last()).toContainText(
        "Quest 1, vote 1",
      );
      expect(shownOn(watch)).toEqual({
        leaderId: seat(2),
        rejections: 1,
        proposals: [0],
        timeouts: ["vote 0", "quest 0", "lead 1"],
      });
      await section.scrollIntoViewIfNeeded();
      await capture(watch, "timer-history");
    });

    test("fifth rejection", { tag: "@7-timer" }, async ({ browser }) => {
      test.setTimeout(300_000);
      const capture = capturesFor(viewport);
      const game = await timedGame(
        browser,
        CLIP_SECONDS,
        viewport,
        SERVER_SECONDS[CLIP_SECONDS],
      );
      const { players, playerAt, seat, act, phase } = game;

      await confirmAll(
        game.table.asTable(),
        players.map((p) => p.held),
      );

      for (let round = 0; round < 4; round += 1) {
        await phase("team_building");
        await act(playerAt(round), {
          type: "propose_team",
          playerIds: [seat(round), seat(round + 1)],
        });
        await phase("team_vote");

        for (const player of players) {
          await act(player, { type: "vote", vote: "reject" });
        }
      }

      await phase("team_building");
      const slow = await game.open(playerAt(4));
      const watch = await game.open(playerAt(1));

      for (const page of [slow, watch]) {
        await expect(
          page.locator("main[data-step='team_building']"),
        ).toBeVisible(STAGE_TIMEOUT);
      }

      game.standIns.lead(
        await game.turnOn("team_building", 0, seat(4)),
        seat(4),
        seat(0),
      );
      await game.rejectAll(playerAt(4), [seat(4), seat(0)]);

      for (const page of [slow, watch]) {
        await expect(page.locator("[data-timeout-notice='lead']")).toBeVisible(
          TIMEOUT_WAIT,
        );
        await expect(page.locator("[data-verdict-line]")).toBeVisible();
        keepView(page);
      }

      await capture(slow, "timer-fifth-rejection-you", endingPlayed);
      await capture(watch, "timer-fifth-rejection", endingPlayed);
    });
  });
}

test.describe(`timer clips ${PHONE.width}`, { tag: "@7-timer" }, () => {
  test("a countdown runs out on a lead, a vote and a quest", async ({
    browser,
  }) => {
    test.setTimeout(420_000);
    const game = await timedGame(
      browser,
      CLIP_SECONDS,
      PHONE,
      SERVER_SECONDS[CLIP_SECONDS],
    );
    const { code, playerAt, seat, act, phase, deadline, standIns } = game;

    const film = async (
      player: HeldPlayer,
      name: string,
      timesOut: () => Promise<void>,
      until: (page: Page, runOut: () => Promise<void>) => Promise<void>,
    ) => {
      const turn = await deadline();

      standIns.countDownFrom(turn, CLIP_COUNTDOWN_MS);
      const filmed = await browser.newContext({
        storageState: await player.context.storageState(),
        viewport: PHONE,
        deviceScaleFactor: 2,
        reducedMotion: "no-preference",
        recordVideo: { dir: test.info().outputPath("video"), size: PHONE },
      });
      let filmedUpTo = 0;
      let video: Video | null = null;

      try {
        const page = await filmed.newPage();

        video = page.video();
        await page.screencast.start({
          onFrame: ({ timestamp }) => {
            filmedUpTo = Math.max(filmedUpTo, timestamp);
          },
        });

        try {
          await shaped(page, standIns);
          await page.goto(`/room/${code}`);
          await onStage(page, "table");
          await until(page, async () => {
            await expect(
              page.getByRole("timer").first().locator("[data-timer-clock]"),
            ).toHaveText(/^0+:00$/, TIMEOUT_WAIT);
            await timesOut();
          });
          const shownAt = Date.now();

          await expect
            .poll(() => filmedUpTo, TIMEOUT_WAIT)
            .toBeGreaterThanOrEqual(shownAt + NOTICE_HOLD_MS);
        } finally {
          await page.screencast.stop();
        }
      } finally {
        await filmed.close();
      }

      if (video) {
        mkdirSync(CLIPS, { recursive: true });
        renameSync(await video.path(), path.join(CLIPS, `${name}-390.webm`));
      }
    };

    await confirmAll(
      game.table.asTable(),
      game.players.map((p) => p.held),
    );
    await phase("team_building");
    await film(
      playerAt(0),
      "timer-lead",
      async () => {
        standIns.lead(
          await game.turnOn("team_building", 0, seat(0)),
          seat(0),
          seat(1),
        );
        await game.rejectAll(playerAt(0), [seat(0), seat(1)]);
      },
      async (page, runOut) => {
        await runOut();
        await expect(page.locator("[data-timeout-notice='lead']")).toBeVisible(
          TIMEOUT_WAIT,
        );
      },
    );

    await act(playerAt(1), {
      type: "propose_team",
      playerIds: [seat(1), seat(2)],
    });
    await phase("team_vote");

    for (const offset of [0, 1, 2, 4]) {
      await act(playerAt(offset), { type: "vote", vote: "approve" });
    }

    await film(
      playerAt(3),
      "timer-vote",
      async () => {
        standIns.vote(await game.turnOn("team_vote", 0, seat(1)), [seat(3)]);
        await act(playerAt(3), { type: "vote", vote: "approve" });
      },
      async (page, runOut) => {
        await runOut();
        await expect(page.locator("[data-timeout-notice='vote']")).toBeVisible(
          TIMEOUT_WAIT,
        );
        await expect(page.locator("[data-tally]")).toBeVisible(TIMEOUT_WAIT);
      },
    );

    await phase("quest");
    await act(playerAt(2), { type: "play_card", card: "success" });
    await film(
      playerAt(3),
      "timer-quest",
      async () => {
        standIns.quest(await game.turnOn("quest", 0, seat(2)));
        await act(playerAt(1), { type: "play_card", card: "success" });
      },
      async (page, runOut) => {
        await dismissRevealOn(page);
        await runOut();
        await expect(page.locator("[data-timeout-notice='quest']")).toBeVisible(
          TIMEOUT_WAIT,
        );
      },
    );
  });
});
