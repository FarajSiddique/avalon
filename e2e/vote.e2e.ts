import { expect, test, type Page } from "@playwright/test";
import {
  closePlayers,
  confirmAll,
  currentView,
  sendRequest,
  STAGE_TIMEOUT,
  startGame,
  type Table,
} from "./room-helpers";

/** Phase 3b: team building, the vote and the vote reveal. */

test.afterEach(closePlayers);

// One five-player game at a time: two at once on a CI runner, beside the
// other files' games, starve the pages (see e2e/game.shots.ts).
test.describe.configure({ mode: "serial" });

const NAMES = ["Wren", "Ansel", "Bram", "Cora", "Dov"];

interface Seat {
  id: string;
  name: string;
  page: Page;
}

/** Everyone at the table on the first table step, with their seat's id. */
async function seatsAtTable(table: Table): Promise<Array<Seat>> {
  const seats: Array<Seat> = [];

  for (const { page, name } of table.players) {
    await expect(page.locator("main[data-step='team_building']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    const view = await currentView(page, table.code);

    if (!view) {
      throw new Error(`No view for ${name}`);
    }

    seats.push({ id: view.you.id, name, page });
  }

  return seats;
}

async function leaderOf(table: Table, seats: Array<Seat>): Promise<Seat> {
  const first = seats[0];
  const view = first ? await currentView(first.page, table.code) : null;
  const leader = seats.find((s) => s.id === view?.leaderId);

  if (!leader) {
    throw new Error("No leader");
  }

  return leader;
}

/** Every word on this page's tags over heads. */
async function tagWords(page: Page): Promise<string> {
  return (await page.locator("[data-tag]").allTextContents()).join(" | ");
}

/** No tag on this page shows a vote: only Voted or Waiting. */
async function expectNoVotesOnTags(page: Page): Promise<void> {
  const words = await tagWords(page);

  expect(words).not.toMatch(/Approve|Reject/);
  await expect(
    page.locator(
      '[data-tag][data-status="approve"], [data-tag][data-status="reject"]',
    ),
  ).toHaveCount(0);
}

test("the leader picks, the table watches, the votes stay hidden, then all turn over", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  // Reduced motion holds each scene on one frame (see game-start.e2e.ts).
  // The full-motion reveal is the next test.
  const table = await startGame(browser, NAMES, { reducedMotion: "reduce" });

  await confirmAll(table);
  const seats = await seatsAtTable(table);
  const leader = await leaderOf(table, seats);
  const others = seats.filter((s) => s !== leader);
  const [watcher] = others;

  if (!watcher) {
    throw new Error("Nobody else");
  }

  const lead = leader.page;
  const watch = watcher.page;

  // The leader's Team list picks; everyone else's is read-only.
  await expect(lead.locator("[data-team-list='pick']")).toBeVisible();
  await expect(watch.locator("[data-team-list='watch']")).toBeVisible();
  await expect(watch.locator("[data-step-panel] h2")).toHaveText(
    `${leader.name} is choosing`,
  );
  await expect(watch.locator("[data-waiting]")).toHaveText(
    `Waiting for ${leader.name}.`,
  );

  const team = lead.getByRole("list", { name: "Team" });
  const propose = lead.getByRole("button", { name: "Propose this team" });

  await expect(lead.locator("[data-waiting]")).toHaveText("0 of 2 chosen");
  await expect(propose).toBeDisabled();
  await expect(
    lead.getByText("Tap a player or their name. You may choose yourself."),
  ).toBeVisible();

  // Two picks: the leader and the watcher. The watcher sees each live.
  await team
    .getByRole("button", { name: new RegExp(`^${leader.name}`) })
    .click();
  await expect(lead.locator("[data-waiting]")).toHaveText("1 of 2 chosen");
  await team
    .getByRole("button", { name: new RegExp(`^${watcher.name}`) })
    .click();
  await expect(lead.locator("[data-waiting]")).toHaveText("2 of 2 chosen");
  await expect(
    lead.getByText("Tap someone again to take them off."),
  ).toBeVisible();
  await expect(
    team.getByRole("button", { name: new RegExp(`^${watcher.name}`) }),
  ).toHaveAttribute("aria-pressed", "true");

  const watchedList = watch.getByRole("list", { name: "Team" });

  await expect(watchedList.getByText("Chosen")).toHaveCount(2);
  await expect(
    watchedList.locator("[data-chosen='true']", { hasText: leader.name }),
  ).toBeVisible();

  // A third pick is refused while the team is full; taking one off works.
  const third = others[1];

  if (!third) {
    throw new Error("Not enough players");
  }

  await team
    .getByRole("button", { name: new RegExp(`^${third.name}`) })
    .click();
  await expect(lead.locator("[data-waiting]")).toHaveText("2 of 2 chosen");
  await team
    .getByRole("button", { name: new RegExp(`^${watcher.name}`) })
    .click();
  await expect(watchedList.getByText("Chosen")).toHaveCount(1);
  await team
    .getByRole("button", { name: new RegExp(`^${third.name}`) })
    .click();
  await expect(propose).toBeEnabled();
  await propose.click();

  // The vote: everyone sees the team in words, and who has voted.
  for (const seat of seats) {
    await expect(seat.page.locator("main[data-step='team_vote']")).toBeVisible(
      STAGE_TIMEOUT,
    );
  }

  const proposesLine = `${leader.name} proposes ${leader.name} and ${third.name} for quest 1.`;

  await expect(watch.getByText(proposesLine)).toBeVisible();
  await expect(
    lead.getByText(`You propose ${leader.name} and ${third.name} for quest 1.`),
  ).toBeVisible();
  await expect(watch.locator("[data-waiting]")).toHaveText(
    /^0 of 5 have voted\. Waiting for /,
  );

  // Four vote: three on their phones, one over the socket. Approve wins.
  const voters = seats.slice(0, 4);
  const last = seats[4];

  if (!last) {
    throw new Error("Five players expected");
  }

  const votes = ["approve", "approve", "reject", "approve"] as const;

  for (const [index, seat] of voters.entries()) {
    const vote = votes[index] ?? "approve";

    if (index < 3) {
      await seat.page
        .getByRole("button", {
          name: vote === "approve" ? "Approve" : "Reject",
          exact: true,
        })
        .click();
      await expect(
        seat.page
          .getByRole("region", { name: "The round" })
          .locator("[data-locked]"),
      ).toHaveText(
        `Your vote is locked:${vote === "approve" ? "Approve" : "Reject"}.`,
      );
    } else {
      const sent = await sendRequest(seat.page, table.code, "game:action", {
        type: "vote",
        vote,
      });

      expect(sent.result?.ok).toBe(true);
    }
  }

  await expect(last.page.locator("[data-waiting]")).toHaveText(
    `4 of 5 have voted. Waiting for you.`,
  );

  // Before the last vote, no page shows anyone else's vote on a tag.
  for (const seat of seats) {
    await expect(
      seat.page.locator('[data-tag][data-status="voted"]'),
    ).toHaveCount(4);
    await expectNoVotesOnTags(seat.page);
  }

  await last.page.getByRole("button", { name: "Approve", exact: true }).click();

  // Every phone shows the reveal over the quest step, and every tag turns.
  for (const seat of seats) {
    const card = seat.page.locator("[data-vote-reveal]");

    await expect(card).toHaveAttribute(
      "data-vote-reveal",
      "approved",
      STAGE_TIMEOUT,
    );
    await expect(seat.page.locator("main[data-step='quest']")).toBeVisible();
    await expect(card.locator("[data-tally]")).toHaveText(
      "Approved 4 to 1.The team goes on the quest.",
    );
    await expect(
      seat.page.locator('[data-tag][data-status="approve"]'),
    ).toHaveCount(4);
    await expect(
      seat.page.locator('[data-tag][data-status="reject"]'),
    ).toHaveCount(1);
  }

  const card = watch.locator("[data-vote-reveal]");

  await expect(card).toContainText(`Reject: ${seats[2]?.name ?? ""}`);

  // Continue closes it on this phone only.
  await watch.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(watch.locator("[data-vote-reveal]")).toHaveCount(0);
  await expect(lead.locator("[data-vote-reveal]")).toBeVisible();

  // Vote history: the row, then every vote by name when opened.
  const history = watch.locator('[data-section="history"]');

  await expect(history.locator("button.sl-disclosure__summary")).toContainText(
    "Last: approved 4 to 1",
  );
  await history.locator("button.sl-disclosure__summary").click();
  const row = history.getByRole("button", { name: /Quest 1, vote 1/ });

  await expect(row).toContainText(
    `${leader.name} proposed ${leader.name} and ${third.name}.`,
  );
  await row.click();
  const named = history.getByRole("list", { name: "Votes on quest 1, vote 1" });

  await expect(named.getByRole("listitem")).toHaveCount(5);
  await expect(named).toContainText(`${seats[2]?.name ?? ""}Reject`);
});

/**
 * Stop this page's installed clock a moment ahead of its own time: no
 * timer fires until the test runs it on. `pauseAt` refuses a time the page
 * has already passed, and a busy runner can take longer than any fixed
 * margin between reading the time and pausing, so it tries again from a
 * fresh reading. A short margin: a long jump would fire the heartbeat as
 * if the socket had gone quiet.
 */
async function holdClock(page: Page): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    const now = await page.evaluate(() => Date.now());

    try {
      await page.clock.pauseAt(now + 3000);

      return;
    } catch (error) {
      if (attempt >= 9 || !String(error).includes("to the past")) {
        throw error;
      }
    }
  }
}

/** Every page drives a socket request of its own seat, in turn. */
async function voteOver(
  table: Table,
  seats: ReadonlyArray<Seat>,
  vote: "approve" | "reject",
): Promise<void> {
  for (const seat of seats) {
    const sent = await sendRequest(seat.page, table.code, "game:action", {
      type: "vote",
      vote,
    });

    expect(sent.result?.ok).toBe(true);
  }
}

test("in full motion, Skip ends one phone's reveal, and a reload lands on its end", async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const table = await startGame(browser, NAMES, { reducedMotion: "reduce" });

  await confirmAll(table);
  const seats = await seatsAtTable(table);
  const leader = await leaderOf(table, seats);
  const [skipper, watcher, reloader, ...rest] = seats;

  if (!skipper || !watcher || !reloader) {
    throw new Error("Five players expected");
  }

  const proposed = await sendRequest(leader.page, table.code, "game:action", {
    type: "propose_team",
    playerIds: [skipper.id, watcher.id],
  });

  expect(proposed.result?.ok).toBe(true);
  await expect(watcher.page.locator("main[data-step='team_vote']")).toBeVisible(
    STAGE_TIMEOUT,
  );

  // Four votes in, over the socket, before the clocks are installed: a
  // request sent from a page on a held clock would wait on its timers.
  await voteOver(
    table,
    [skipper, watcher, reloader, ...rest].slice(0, 4),
    "reject",
  );

  // Count every message the skipper's phone sends from here on (pings
  // aside), on <html data-sent>, without reloading it.
  await skipper.page.evaluate(() => {
    const send = WebSocket.prototype.send;
    const root = document.documentElement;

    root.dataset.sent = "0";

    Object.defineProperty(WebSocket.prototype, "send", {
      configurable: true,
      value(this: WebSocket, ...args: Parameters<typeof send>) {
        if (args[0] !== "ping") {
          root.dataset.sent = String(Number(root.dataset.sent) + 1);
        }

        send.apply(this, args);
      },
    });
  });

  // Two phones in full motion for the reveal, each on a clock the test
  // holds: both stop before the last vote, so neither sequence can run on
  // (or end) on its own while a busy runner is slow to act.
  // No reload: building the scene again in software costs minutes on a
  // runner. The reveal's timers are set after this, so the clock has them.
  for (const phone of [skipper, watcher]) {
    await phone.page.clock.install();
    await phone.page.emulateMedia({ reducedMotion: "no-preference" });
  }

  await holdClock(skipper.page);
  await holdClock(watcher.page);
  const lastSeat = seats[4];

  if (!lastSeat) {
    throw new Error("Five players expected");
  }

  await voteOver(table, [lastSeat], "reject");

  const skipCard = skipper.page.locator("[data-vote-reveal]");
  const watchCard = watcher.page.locator("[data-vote-reveal]");

  await expect(skipCard).toHaveAttribute(
    "data-vote-reveal",
    "rejected",
    STAGE_TIMEOUT,
  );
  await expect(watchCard).toHaveAttribute(
    "data-motion",
    "running",
    STAGE_TIMEOUT,
  );
  await expect(watchCard).toContainText("The votes turn over together.");

  // Skip on one phone: the card jumps to its end there, and nothing is sent.
  const before = await skipper.page.locator("html").getAttribute("data-sent");

  await expect(skipCard).toHaveAttribute("data-motion", "running");
  await skipper.page.getByRole("button", { name: "Skip" }).click();
  await expect(skipCard).toHaveAttribute("data-motion", "still");
  await expect(skipCard.locator("[data-tally]")).toContainText(
    "Rejected 0 to 5.",
  );
  await expect(skipper.page.getByRole("button", { name: "Skip" })).toHaveCount(
    0,
  );
  await expect(skipper.page.locator("html")).toHaveAttribute(
    "data-sent",
    before ?? "0",
  );
  // Held still again: a scene animating in software starves the others.
  await skipper.page.emulateMedia({ reducedMotion: "reduce" });
  await skipper.page.clock.resume();

  // The other phone is still mid-sequence, then plays on to the end.
  await expect(watchCard).toHaveAttribute("data-motion", "running");
  await expect(watchCard).toContainText("The votes turn over together.");
  await watcher.page.clock.runFor(2500);
  await expect(watchCard).toHaveAttribute("data-motion", "still");
  await expect(watchCard.locator("[data-tally]")).toContainText(
    "Rejected 0 to 5.The crown passes to",
  );
  await watcher.page.emulateMedia({ reducedMotion: "reduce" });
  await watcher.page.clock.resume();

  // A reload mid-reveal: no card, the end state (the latest vote, the pip).
  await expect(reloader.page.locator("[data-vote-reveal]")).toBeVisible();
  await reloader.page.reload();
  await expect(
    reloader.page.locator("main[data-step='team_building']"),
  ).toBeVisible(STAGE_TIMEOUT);
  await expect(reloader.page.locator("[data-vote-reveal]")).toHaveCount(0);
  await expect(
    reloader.page
      .locator('[data-section="history"]')
      .locator("button.sl-disclosure__summary"),
  ).toContainText("Last: rejected 0 to 5");
  await expect(reloader.page.locator("main")).toContainText("Rejected 1 of 5");
});

/**
 * Lets a test cut this window's room sockets and keep new ones from
 * opening, then let them open again, as a phone losing its signal does.
 * Each window has its own switch, so a request sent from another page of
 * the same browser still gets through.
 */
function socketSwitch(): void {
  const Real = window.WebSocket;
  const sockets: Array<WebSocket> = [];
  const state = { blocked: false, open: 0 };

  const count = (by: number) => {
    state.open += by;
    document.documentElement.dataset.sockets = String(state.open);
  };

  window.addEventListener("test:cut-sockets", () => {
    state.blocked = true;
    sockets.forEach((socket) => socket.close());
  });
  window.addEventListener("test:restore-sockets", () => {
    state.blocked = false;
    window.dispatchEvent(new Event("online"));
  });
  window.WebSocket = class extends Real {
    constructor(url: string | URL, protocols?: string | Array<string>) {
      // Port 9 (discard): the socket fails, and the client retries.
      super(state.blocked ? "ws://127.0.0.1:9/" : url, protocols);
      sockets.push(this);
      // How many are open, for the test to wait on: <html data-sockets>.
      this.addEventListener("open", () => count(1));
      this.addEventListener("close", (event) => {
        if (event.target === this && this.url.includes("/api/socket/")) {
          count(-1);
        }
      });
    }
  };
}

async function cut(page: Page): Promise<void> {
  await page.evaluate(() =>
    window.dispatchEvent(new Event("test:cut-sockets")),
  );
}

async function restore(page: Page): Promise<void> {
  await page.evaluate(() =>
    window.dispatchEvent(new Event("test:restore-sockets")),
  );
}

test("an offline pick falls back to the room's draft, and a reconnect replays no vote", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const table = await startGame(browser, NAMES, { reducedMotion: "reduce" });

  await confirmAll(table);
  const seats = await seatsAtTable(table);
  const leader = await leaderOf(table, seats);
  const sleeper = seats.find((s) => s !== leader);

  if (!sleeper) {
    throw new Error("Nobody else");
  }

  for (const seat of [leader, sleeper]) {
    const player = table.players.find((p) => p.page === seat.page);

    await player?.context.addInitScript(socketSwitch);
    await seat.page.reload();
    await expect(
      seat.page.locator("main[data-step='team_building']"),
    ).toBeVisible(STAGE_TIMEOUT);
  }

  // Offline, a pick shows and then falls back: the room never got it.
  const lead = leader.page;
  const team = lead.getByRole("list", { name: "Team" });
  const row = team.getByRole("button", { name: new RegExp(`^${leader.name}`) });

  await cut(lead);
  await expect(lead.locator("html")).toHaveAttribute("data-sockets", "0");
  await row.click();
  await expect(row).toHaveAttribute("aria-pressed", "false");
  await expect(lead.locator("[data-waiting]")).toHaveText("0 of 2 chosen");
  await restore(lead);
  await expect(lead.locator("html")).toHaveAttribute(
    "data-sockets",
    "1",
    STAGE_TIMEOUT,
  );
  await expect(row).toHaveAttribute("aria-pressed", "false");

  // Back online, picks and Propose work.
  await row.click();
  await team
    .getByRole("button", { name: new RegExp(`^${sleeper.name}`) })
    .click();
  await lead.getByRole("button", { name: "Propose this team" }).click();
  await expect(sleeper.page.locator("main[data-step='team_vote']")).toBeVisible(
    STAGE_TIMEOUT,
  );

  // One phone votes, loses its signal, and the rest reject the team.
  await sleeper.page
    .getByRole("button", { name: "Reject", exact: true })
    .click();
  await expect(
    sleeper.page
      .getByRole("region", { name: "The round" })
      .locator("[data-locked]"),
  ).toBeVisible();
  await cut(sleeper.page);
  await expect(sleeper.page.locator("html")).toHaveAttribute(
    "data-sockets",
    "0",
  );
  await voteOver(
    table,
    seats.filter((s) => s !== sleeper),
    "reject",
  );
  await expect(lead.locator("[data-vote-reveal]")).toBeVisible(STAGE_TIMEOUT);

  // Its first view after reconnecting is the end state: no reveal card.
  await restore(sleeper.page);
  await expect(
    sleeper.page.locator("main[data-step='team_building']"),
  ).toBeVisible(STAGE_TIMEOUT);
  await expect(sleeper.page.locator("[data-vote-reveal]")).toHaveCount(0);
  await expect(
    sleeper.page
      .locator('[data-section="history"]')
      .locator("button.sl-disclosure__summary"),
  ).toContainText("Last: rejected 0 to 5");
  await expect(sleeper.page.locator("main")).toContainText("Rejected 1 of 5");
});
