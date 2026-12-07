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
  test.setTimeout(300_000);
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

  // Two phones in full motion for the reveal. The watcher's clock stops
  // just before it, so its sequence waits wherever it is until resumed.
  await skipper.page.emulateMedia({ reducedMotion: "no-preference" });
  await watcher.page.emulateMedia({ reducedMotion: "no-preference" });
  await watcher.page.clock.install();
  await watcher.page.reload();
  await expect(watcher.page.locator("main[data-step='team_vote']")).toBeVisible(
    STAGE_TIMEOUT,
  );

  const sentFrames: Array<string> = [];

  skipper.page.on("websocket", (socket) => {
    socket.on("framesent", (frame) => {
      if (typeof frame.payload === "string") {
        sentFrames.push(frame.payload);
      }
    });
  });

  await voteOver(
    table,
    [skipper, watcher, reloader, ...rest].slice(0, 4),
    "reject",
  );
  await watcher.page.clock.pauseAt(Date.now() + 1000);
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
  const before = sentFrames.length;

  await skipper.page.getByRole("button", { name: "Skip" }).click();
  await expect(skipCard).toHaveAttribute("data-motion", "still");
  await expect(skipCard.locator("[data-tally]")).toContainText(
    "Rejected 0 to 5.",
  );
  await expect(skipper.page.getByRole("button", { name: "Skip" })).toHaveCount(
    0,
  );
  expect(sentFrames.slice(before).filter((f) => f !== "ping")).toEqual([]);

  // The other phone is still mid-sequence, then plays on to the end.
  await expect(watchCard).toHaveAttribute("data-motion", "running");
  await expect(watchCard).toContainText("The votes turn over together.");
  await watcher.page.clock.runFor(2500);
  await expect(watchCard).toHaveAttribute("data-motion", "still");
  await expect(watchCard.locator("[data-tally]")).toContainText(
    "Rejected 0 to 5.The crown passes to",
  );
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

  await skipper.page.emulateMedia({ reducedMotion: "reduce" });
  await watcher.page.emulateMedia({ reducedMotion: "reduce" });
});
