import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
} from "@playwright/test";
import {
  lobbyAfter,
  roleViews,
  tableViews,
} from "../src/components/table/table-fixtures";
import {
  BIG_SCREEN_REVEAL,
  ENDING_BRANCH,
  ENDING_OPENING,
  REVEAL_TIMELINE,
} from "../src/components/table/timelines";
import type { GameView } from "../src/shared/views";
import {
  asGuest,
  beforeLastVote,
  endedByHost,
  endedForGuest,
  hostAssassination,
  hostEnding,
  lastVoteEnds,
  newHost,
  onScreen,
  tenSeats,
} from "./end-game-views";
import { endRow, menu, menuButton, openMenu } from "./game-menu";
import { mockedRoom } from "./mock-room";
import {
  closePlayers,
  currentView,
  newPlayer,
  onStage,
  openGamePage,
  sendRequest,
  STAGE_TIMEOUT,
  startHeldGame,
} from "./room-helpers";
import { cut, restore, socketSwitch } from "./socket-switch";
import { expectStep, recordSends, watchGameTable } from "./watch-game-table";

test.afterEach(closePlayers);

const PHONE = { width: 390, height: 844 };
const TABLET = { width: 800, height: 1000 };
const DESK = { width: 1440, height: 900 };
const NAMES = ["Wren", "Ansel", "Bram", "Cora", "Dov"];
const ENDING_MS = ENDING_OPENING.strike + ENDING_BRANCH.end;

const sheet = (page: Page) =>
  page.getByRole("dialog", { name: "End this game?" });
const keepPlaying = (page: Page) =>
  sheet(page).getByRole("button", { name: "Keep playing" });
const confirmEnd = (page: Page) =>
  sheet(page).getByRole("button", { name: "End game" });
const line = (page: Page) => page.locator("[data-ended-early]");
const notice = (page: Page) =>
  page.getByRole("status").filter({ hasText: "ended the game" });
const ends = (requests: ReadonlyArray<string>) =>
  requests.filter((event) => event === "room:end");

async function phone(browser: Browser, viewport = PHONE): Promise<Page> {
  return (await newPlayer(browser, { viewport, deviceScaleFactor: 1 })).page;
}

async function openConfirm(page: Page): Promise<void> {
  await openMenu(page);
  await endRow(page).click();
  await expect(menu(page)).toHaveCount(0);
  await expect(sheet(page)).toBeVisible();
  await expect(keepPlaying(page)).toBeFocused();
}

const SURFACES: ReadonlyArray<{ name: string; view: GameView }> = [
  { name: "table", view: tableViews.propose },
  { name: "role screen", view: roleViews.merlin },
  { name: "controller", view: onScreen(tableViews.propose) },
  { name: "controller role reveal", view: onScreen(roleViews.merlin) },
];

async function expectTarget(target: Locator): Promise<void> {
  await expect(target).toBeInViewport({ ratio: 1 });
  const box = await target.boundingBox();

  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
}

for (const { name, view } of SURFACES) {
  test(
    `on the ${name} End game is only in the host's menu, and a guest's menu names the host instead`,
    { tag: ["@6g-check-9", "@6g-check-10"] },
    async ({ browser }) => {
      const page = await phone(browser);
      const room = await mockedRoom(page, view);

      for (const viewport of [PHONE, DESK]) {
        await page.setViewportSize(viewport);
        await expectTarget(menuButton(page));
        await expect(page.getByText("End game", { exact: true })).toHaveCount(
          0,
        );
        await openMenu(page);
        await expectTarget(endRow(page));
        await page.keyboard.press("Escape");
        await expect(menu(page)).toHaveCount(0);
        await expect(menuButton(page)).toBeFocused();
      }

      room.send(asGuest(view));

      for (const viewport of [PHONE, DESK]) {
        await page.setViewportSize(viewport);
        await openMenu(page);
        await expect(
          menu(page).getByText("Only the host, Wren, can end the game."),
        ).toBeInViewport({ ratio: 1 });
        await expect(endRow(page)).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(menu(page)).toHaveCount(0);
      }
    },
  );
}

test(
  "the menu closes on its button, a press outside and Escape",
  { tag: "@6g-check-10" },
  async ({ browser }) => {
    const page = await phone(browser);
    const closeButton = menu(page).getByRole("button", { name: "Close menu" });

    await mockedRoom(page, tableViews.propose);
    await onStage(page, "table");

    for (const viewport of [PHONE, TABLET, DESK]) {
      await page.setViewportSize(viewport);

      for (const leave of [
        () => closeButton.click(),
        () => page.mouse.click(195, 60),
        () => page.keyboard.press("Escape"),
      ]) {
        await openMenu(page);
        await expectTarget(closeButton);
        await leave();
        await expect(menu(page)).toHaveCount(0);
        await expect(menuButton(page)).toBeFocused();
      }
    }
  },
);

test("the menu sits on the bottom edge below 1024px and under its button from there", async ({
  browser,
}) => {
  const page = await phone(browser);

  await mockedRoom(page, tableViews.propose);
  await onStage(page, "table");
  await openMenu(page);

  const bottomGap = () =>
    menu(page).evaluate((dialog) =>
      Math.round(innerHeight - dialog.getBoundingClientRect().bottom),
    );

  for (const width of [390, 640, 1023]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(bottomGap).toBe(0);
  }

  await page.setViewportSize({ width: 1024, height: 844 });
  await expect.poll(bottomGap).toBeGreaterThan(100);
});

test("the menu sets the sound on a table, and a controller's menu has no sound but has the table switch", async ({
  browser,
}) => {
  const page = await phone(browser);
  const room = await mockedRoom(page, tableViews.propose);
  const soundSwitch = menu(page).getByRole("switch", { name: "Sound" });
  const tableHere = menu(page).getByRole("switch", {
    name: "Show the table here",
  });

  await expect(page.locator(".sl-soundtoggle")).toBeHidden();
  await openMenu(page);
  await expect(tableHere).toHaveCount(0);
  await expect(soundSwitch).toHaveAttribute("aria-checked", "false");
  await soundSwitch.click();
  await expect(soundSwitch).toHaveAttribute("aria-checked", "true");
  await menu(page).getByRole("slider", { name: "Volume" }).fill("35");
  await expect(menu(page).getByText("35%")).toBeVisible();

  room.send(onScreen(tableViews.propose));
  await expect(page.getByTestId("controller")).toBeVisible();
  await expect(menu(page)).toBeVisible();
  await expect(soundSwitch).toHaveCount(0);
  await tableHere.click();
  await expect(page.getByTestId("controller")).toHaveCount(0);
  await expect(tableHere).toHaveAttribute("aria-checked", "true");
  await expect(soundSwitch).toHaveCount(1);
});

test("the menu copies the room link", async ({ browser }) => {
  const { context, page } = await newPlayer(browser, {
    viewport: DESK,
    deviceScaleFactor: 1,
  });

  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockedRoom(page, tableViews.propose);
  await onStage(page, "table");
  await openMenu(page);
  await menu(page).getByRole("button", { name: "Copy link" }).click();
  await expect(
    menu(page).getByRole("button", { name: "Copied" }),
  ).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    page.url(),
  );
});

test("a ten-seat leader on a short desktop can reach every pick and still sees the quests", async ({
  browser,
}) => {
  const page = await phone(browser, { width: 1440, height: 768 });

  await mockedRoom(page, tenSeats(tableViews.propose));
  await onStage(page, "table");
  const picks = page.locator("[data-step-panel] button.sl-team-row");

  await expect(picks).toHaveCount(10);

  for (const height of [900, 768, 640]) {
    await page.setViewportSize({ width: 1440, height });
    await picks.last().scrollIntoViewIfNeeded();
    await expect(picks.last()).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: /^Quests/ })).toBeInViewport({
      ratio: 1,
    });
  }
});

test(
  "the confirm has the agreed words, and three ways out that send nothing",
  { tag: "@6g-check-11" },
  async ({ browser }) => {
    const page = await phone(browser);
    const room = await mockedRoom(page, tableViews.propose);

    const ways = [
      () => keepPlaying(page).click(),
      () => page.keyboard.press("Escape"),
      () => page.mouse.click(195, 60),
    ];

    for (const leave of ways) {
      await openConfirm(page);
      await expect(sheet(page)).toHaveAccessibleDescription(
        "Everyone goes back to the lobby and nobody wins. You keep the same room, seats and settings. Roles stay secret.",
      );
      await expect(sheet(page).getByRole("button")).toHaveText([
        "Keep playing",
        "End game",
      ]);
      await leave();
      await expect(sheet(page)).toHaveCount(0);
      await expect(menuButton(page)).toBeFocused();
    }

    expect(ends(room.requests())).toEqual([]);
  },
);

test(
  "a double tap sends one request, waits, then lands in the lobby",
  { tag: "@6g-check-12" },
  async ({ browser }) => {
    const page = await phone(browser);
    const room = await mockedRoom(page, tableViews.propose, {
      hold: "room:end",
    });

    await openConfirm(page);
    await confirmEnd(page).dblclick();
    await expect(
      sheet(page).getByRole("button", { name: "Ending…" }),
    ).toBeDisabled();
    await expect(keepPlaying(page)).toBeDisabled();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeVisible();

    room.answer("ok");
    room.send(endedByHost);
    await expect(line(page)).toHaveText("You ended the last game early.");
    await expect(sheet(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
    expect(ends(room.requests())).toHaveLength(1);
  },
);

for (const refusal of [
  { code: "RATE_LIMITED", message: "Too fast." },
  { code: "NOT_ALLOWED", message: "Something went wrong." },
] as const) {
  test(
    `a request that fails with ${refusal.code} is announced in the open sheet and a second try works`,
    { tag: "@6g-check-13" },
    async ({ browser }) => {
      const page = await phone(browser);
      const room = await mockedRoom(page, tableViews.propose, {
        hold: "room:end",
      });

      await openConfirm(page);
      await confirmEnd(page).click();
      await expect.poll(() => ends(room.requests()).length).toBe(1);
      room.answer(refusal);
      await expect(sheet(page).getByRole("alert")).toHaveText(
        "Couldn't end the game. Check your connection and try again.",
      );
      await expect(keepPlaying(page)).toBeEnabled();
      await expect(confirmEnd(page)).toBeFocused();

      await confirmEnd(page).click();
      await expect.poll(() => ends(room.requests()).length).toBe(2);
      room.answer("ok");
      room.send(endedByHost);
      await expect(line(page)).toHaveText("You ended the last game early.");
    },
  );
}

test(
  "the confirm survives a phase change and closes when the host role moves",
  { tag: "@6g-check-14" },
  async ({ browser }) => {
    const page = await phone(browser);
    const room = await mockedRoom(page, roleViews.merlin);

    await openConfirm(page);
    room.send(tableViews.propose);
    await expect(page.locator("main[data-step='team_building']")).toBeAttached(
      STAGE_TIMEOUT,
    );
    await expect(sheet(page)).toBeVisible();
    room.send(tableViews.vote);
    await expect(page.locator("main[data-step='team_vote']")).toBeAttached();
    await expect(sheet(page)).toBeVisible();

    room.send(newHost(tableViews.vote));
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await openMenu(page);
    await expect(endRow(page)).toHaveCount(0);
    expect(ends(room.requests())).toEqual([]);
  },
);

test(
  "the confirm closes without an error when the ending takes the screen, or a request loses the race to it",
  { tag: "@6g-check-14" },
  async ({ browser }) => {
    const page = await phone(browser);
    const room = await mockedRoom(page, hostAssassination, {
      hold: "room:end",
    });

    await openConfirm(page);
    await confirmEnd(page).click();
    await expect.poll(() => ends(room.requests()).length).toBe(1);
    room.send(hostEnding);
    room.answer({ code: "NOT_ALLOWED", message: "No game is running." });
    await expect(page.locator("main[data-step='game_over']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await openMenu(page);
    await expect(endRow(page)).toHaveCount(0);
  },
);

test(
  "when the last vote ends the game, the table keeps End game and the confirm until the ending shows",
  { tag: "@6g-check-15" },
  async ({ browser }) => {
    const page = await phone(browser);
    const room = await mockedRoom(page, beforeLastVote, { clock: "frozen" });

    await openConfirm(page);
    room.send(lastVoteEnds);
    await expect(page.locator("[data-vote-reveal]")).toBeAttached();
    await page.clock.fastForward(REVEAL_TIMELINE.end);
    await expect(sheet(page)).toBeVisible();

    for (let i = 0; i < 40 && (await sheet(page).count()) > 0; i += 1) {
      await expect(page.locator("[data-verdict]")).toHaveCount(0);
      await page.clock.fastForward(500);
    }

    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator("[data-vote-reveal]")).toHaveCount(0);
    await expect(page.locator("main[data-step='game_over']")).toBeVisible();
    await openMenu(page);
    await expect(endRow(page)).toHaveCount(0);
  },
);

test(
  "a confirm refused because the last vote ended the game keeps saying Ending until the ending shows",
  { tag: "@6g-check-15" },
  async ({ browser }) => {
    const page = await phone(browser);
    const room = await mockedRoom(page, beforeLastVote, {
      clock: "frozen",
      hold: "room:end",
    });
    const ending = sheet(page).getByRole("button", { name: "Ending…" });

    await openConfirm(page);
    room.send(lastVoteEnds);
    await expect(page.locator("[data-vote-reveal]")).toBeAttached();
    await confirmEnd(page).click();
    await expect.poll(() => ends(room.requests()).length).toBe(1);
    room.answer({ code: "NOT_ALLOWED", message: "There is no game to end." });
    await page.clock.fastForward(REVEAL_TIMELINE.end);
    await expect(ending).toBeDisabled();

    for (let i = 0; i < 40 && (await sheet(page).count()) > 0; i += 1) {
      await expect(page.locator("[data-verdict]")).toHaveCount(0);
      await expect(page.getByRole("alert")).toHaveCount(0);
      await page.clock.fastForward(500);
    }

    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator("main[data-step='game_over']")).toBeVisible();
  },
);

test(
  "a failure left open when the last vote ends the game does not change until the ending shows",
  { tag: "@6g-check-15" },
  async ({ browser }) => {
    const page = await phone(browser);
    const room = await mockedRoom(page, beforeLastVote, {
      clock: "frozen",
      hold: "room:end",
    });

    await openConfirm(page);
    await confirmEnd(page).click();
    await expect.poll(() => ends(room.requests()).length).toBe(1);
    room.answer({ code: "RATE_LIMITED", message: "Too fast." });
    await expect(sheet(page).getByRole("alert")).toBeVisible();

    room.send(lastVoteEnds);
    await expect(page.locator("[data-vote-reveal]")).toBeAttached();
    await page.clock.fastForward(REVEAL_TIMELINE.end);
    await expect(sheet(page).getByRole("alert")).toBeVisible();
    await expect(confirmEnd(page)).toBeEnabled();
    await expect(keepPlaying(page)).toBeEnabled();

    for (let i = 0; i < 40 && (await sheet(page).count()) > 0; i += 1) {
      await expect(page.locator("[data-verdict]")).toHaveCount(0);
      await page.clock.fastForward(500);
    }

    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator("main[data-step='game_over']")).toBeVisible();
  },
);

test(
  "a refused confirm does not stay open over the next game",
  { tag: "@6g-check-14" },
  async ({ browser }) => {
    const page = await phone(browser);
    const room = await mockedRoom(page, beforeLastVote, {
      clock: "frozen",
      hold: "room:end",
    });

    await openConfirm(page);
    room.send(lastVoteEnds);
    await expect(page.locator("[data-vote-reveal]")).toBeAttached();
    await confirmEnd(page).click();
    await expect.poll(() => ends(room.requests()).length).toBe(1);
    room.answer({ code: "NOT_ALLOWED", message: "There is no game to end." });
    room.send(lobbyAfter(true));
    await expect(
      sheet(page).getByRole("button", { name: "Ending…" }),
    ).toBeDisabled();

    room.send(roleViews.merlin);
    await expect(page.getByRole("heading", { name: "Your role" })).toBeVisible(
      STAGE_TIMEOUT,
    );
    await expect(sheet(page)).toHaveCount(0);
  },
);

test(
  "when the last vote ends the game, an open menu keeps End game until the ending shows",
  { tag: "@6g-check-15" },
  async ({ browser }) => {
    const page = await phone(browser);
    const room = await mockedRoom(page, beforeLastVote, { clock: "frozen" });

    await openMenu(page);
    room.send(lastVoteEnds);
    await expect(page.locator("[data-vote-reveal]")).toBeAttached();
    await page.clock.fastForward(REVEAL_TIMELINE.end);
    await expect(endRow(page)).toBeVisible();
    await endRow(page).focus();

    for (let i = 0; i < 40 && (await endRow(page).count()) > 0; i += 1) {
      await expect(page.locator("[data-verdict]")).toHaveCount(0);
      await page.clock.fastForward(500);
    }

    await expect(endRow(page)).toHaveCount(0);
    await expect(
      menu(page).getByRole("button", { name: "Close menu" }),
    ).toBeFocused();
    await expect(page.locator("main[data-step='game_over']")).toBeAttached();
  },
);

test(
  "when the last vote ends the game, the controller keeps End game and the confirm until its hold is over",
  { tag: "@6g-check-15" },
  async ({ browser }) => {
    const page = await phone(browser);
    const controller = page.getByTestId("controller");
    const room = await mockedRoom(page, onScreen(beforeLastVote), {
      clock: "frozen",
      scene: false,
    });

    await openConfirm(page);
    room.send(onScreen(lastVoteEnds));
    await expect(controller).toHaveAttribute("data-holding", /./);
    await page.clock.fastForward(BIG_SCREEN_REVEAL.vote - 500);
    await expect(sheet(page)).toBeVisible();
    await expect(page.locator("[data-result-line]")).toHaveCount(0);

    await page.clock.fastForward(500 + ENDING_MS);
    await expect(page.locator("[data-result-line='evil']")).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    await openMenu(page);
    await expect(endRow(page)).toHaveCount(0);
  },
);

test(
  "the host's button ends a real game, and a guest sees who ended it until the next Start",
  { tag: ["@6g-check-12", "@6g-check-16"] },
  async ({ browser }) => {
    test.setTimeout(300_000);
    const game = await startHeldGame(browser, NAMES, { viewport: PHONE });
    const [wren, ansel] = game.players;

    if (!wren || !ansel) {
      throw new Error("A host and a guest");
    }

    await game.hostPage.close();
    const host = await wren.context.newPage();
    const sent = recordSends(host);

    await host.goto(`/room/${game.code}`);
    const guest = await openGamePage(ansel, game.code);

    await expect(guest.getByRole("heading", { name: "Your role" })).toBeVisible(
      STAGE_TIMEOUT,
    );
    await openConfirm(host);
    await confirmEnd(host).click();

    await expect(line(host)).toHaveText(
      "You ended the last game early.",
      STAGE_TIMEOUT,
    );
    await expect(notice(host)).toHaveCount(0);
    expect(ends(sent())).toEqual(["room:end"]);
    console.log(`the host's page sent: ${JSON.stringify(sent())}`);

    await expect(notice(guest)).toHaveText("Wren ended the game");
    await expect(line(guest)).toHaveText("Wren ended the last game early.");
    await expect(notice(guest)).toHaveCount(0, STAGE_TIMEOUT);
    await expect(line(guest)).toHaveText("Wren ended the last game early.");

    for (const player of game.players.slice(1)) {
      await sendRequest(player.held, game.code, "lobby:ready", { ready: true });
    }

    await host.getByRole("button", { name: "Start", exact: true }).click();
    await expect(guest.getByRole("heading", { name: "Your role" })).toBeVisible(
      STAGE_TIMEOUT,
    );
    await expect(line(guest)).toHaveCount(0);
    expect((await currentView(ansel.held, game.code))?.stage).toBe("game");
  },
);

test(
  "a player who was Away gets the line without the notice, and the line names nobody once the host has left",
  { tag: "@6g-check-17" },
  async ({ browser }) => {
    test.setTimeout(300_000);
    const game = await startHeldGame(browser, NAMES, { viewport: PHONE });
    const [wren, ansel] = game.players;

    if (!wren || !ansel) {
      throw new Error("A host and a guest");
    }

    await ansel.context.addInitScript(socketSwitch);
    const guest = await openGamePage(ansel, game.code);

    await expect(guest.getByRole("heading", { name: "Your role" })).toBeVisible(
      STAGE_TIMEOUT,
    );
    await guest.evaluate(() => {
      new MutationObserver(() => {
        if (document.body.innerText.includes("Wren ended the game")) {
          document.documentElement.dataset.sawNotice = "yes";
        }
      }).observe(document.body, { childList: true, subtree: true });
    });
    await cut(guest);
    await expect(guest.locator("html")).toHaveAttribute("data-sockets", "0");

    const ended = await sendRequest(wren.held, game.code, "room:end", null);

    expect(ended.result?.ok, JSON.stringify(ended.result)).toBe(true);
    await restore(guest);
    await expect(line(guest)).toHaveText(
      "Wren ended the last game early.",
      STAGE_TIMEOUT,
    );
    await expect(guest.locator("html")).not.toHaveAttribute("data-saw-notice");

    const host = await openGamePage(wren, game.code);

    await host.getByRole("button", { name: "Leave room" }).click();
    await host.getByRole("button", { name: "Leave", exact: true }).click();
    await expect(line(guest)).toHaveText("The last game was ended early.");
  },
);

test(
  "the big screen goes back to its join screen with the line first, and the controllers to the lobby",
  { tag: ["@6g-check-9", "@6g-check-18"] },
  async ({ browser }) => {
    test.setTimeout(300_000);
    const table = await watchGameTable(
      browser,
      { viewport: DESK },
      { ladyOfTheLake: false },
    );
    const { code, screen, seats } = table;

    await table.start();
    const pages: Array<Page> = [];

    for (const seat of seats.slice(0, 2)) {
      const page = await seat.context.newPage();

      await page.goto(`/room/${code}`);
      await expect(page.getByTestId("controller")).toBeVisible(STAGE_TIMEOUT);
      pages.push(page);
    }

    const [host, guest] = pages;

    if (!host || !guest) {
      throw new Error("Two phones");
    }

    const anyEnd = screen.getByRole("button", { name: "End game" });

    for (const viewport of [PHONE, DESK]) {
      await screen.setViewportSize(viewport);
      await expect(anyEnd).toHaveCount(0);
    }

    await table.confirm(seats);
    await expectStep(screen, "team_building");
    await expect(anyEnd).toHaveCount(0);
    await expect(menuButton(screen)).toHaveCount(0);
    await openMenu(guest);
    await expect(endRow(guest)).toHaveCount(0);

    await openConfirm(host);
    await confirmEnd(host).click();
    await expectStep(screen, "lobby");
    await expect(screen.getByTestId("join-qr")).toBeVisible();
    await expect(screen.getByTestId("watch-line").first()).toHaveText(
      "Wren ended the last game early.",
    );
    await expect(line(host)).toHaveText("You ended the last game early.");
    await expect(line(guest)).toHaveText("Wren ended the last game early.");
    await expect(guest.getByTestId("controller")).toHaveCount(0);
  },
);

async function recordMotion(page: Page): Promise<() => Promise<string>> {
  await page.evaluate(() => {
    document.addEventListener("animationstart", ({ animationName }) => {
      const long = document
        .getAnimations()
        .some(
          (animation) =>
            "animationName" in animation &&
            animation.animationName === animationName &&
            Number(animation.effect?.getComputedTiming().duration) > 20,
        );

      if (long) {
        const seen = document.documentElement.dataset.motion ?? "";

        document.documentElement.dataset.motion = `${seen}[${animationName}]`;
      }
    });
  });

  return async () =>
    (await page.locator("html").getAttribute("data-motion")) ?? "";
}

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  const still = reducedMotion === "reduce";

  test(
    `the sheet and the notice ${still ? "appear in place with reduced motion" : "slide in without it"}`,
    { tag: "@6g-check-19" },
    async ({ browser }) => {
      const { page } = await newPlayer(browser, {
        viewport: PHONE,
        reducedMotion,
      });
      const room = await mockedRoom(page, asGuest(tableViews.propose));

      room.send(tableViews.propose);
      const motion = await recordMotion(page);

      await openConfirm(page);

      if (!still) {
        await expect.poll(motion).toContain("[sl-sheet-in]");
      }

      await keepPlaying(page).click();
      room.send(asGuest(tableViews.propose));
      room.send(endedForGuest);
      await expect(notice(page)).toBeVisible();
      await expect
        .poll(motion)
        .toContain(still ? "[sl-toast-hold]" : "[sl-toast]");

      if (still) {
        expect(await motion()).not.toContain("[sl-sheet-in]");
        expect(await motion()).not.toContain("[sl-toast]");
      }
    },
  );
}

test("a normal return to the lobby shows no early-end line", async ({
  browser,
}) => {
  const page = await phone(browser);
  const room = await mockedRoom(page, asGuest(tableViews.propose));

  room.send(lobbyAfter());
  await expect(page.getByRole("status").first()).toBeAttached();
  await expect(page.locator("[data-stage='lobby']")).toBeVisible(STAGE_TIMEOUT);
  await expect(line(page)).toHaveCount(0);
  await expect(notice(page)).toHaveCount(0);
});
