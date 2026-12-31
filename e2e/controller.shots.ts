import { mkdirSync, renameSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { TABLE_HERE_KEY } from "../src/client/storage-keys";
import {
  assassinationView,
  endingView,
  PLAYER_IDS,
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
import { openMenu } from "./game-menu";
import { finishTransitions, mockedRoom } from "./mock-room";
import {
  closePlayers,
  holdClock,
  newPlayer,
  STAGE_TIMEOUT,
} from "./room-helpers";

test.afterEach(closePlayers);

const OUT = path.join(
  import.meta.dirname,
  "..",
  "docs",
  "design",
  "screenshots",
  "controller",
);

const PHONE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  reducedMotion: "reduce",
} as const;

function phoneOrDesk(width: 390 | 1440) {
  return width === 390
    ? PHONE
    : ({ viewport: { width, height: 900 }, reducedMotion: "reduce" } as const);
}

const ENDING_MS = ENDING_OPENING.strike + ENDING_BRANCH.end;

function onScreen(view: GameView): GameView {
  return { ...view, bigScreen: true };
}

const roleBefore = onScreen(roleViews.merlin);

const roleAfter: GameView = {
  ...roleBefore,
  phase: {
    name: "role_reveal",
    confirmedIds: [PLAYER_IDS.mira, PLAYER_IDS.kay, PLAYER_IDS.wren],
    youConfirmed: true,
  },
};

const picking = onScreen(tableViews.propose);

const waitingForLeader: GameView = { ...picking, leaderId: PLAYER_IDS.kay };

const voting = onScreen(tableViews.vote);

const voteLocked: GameView = {
  ...voting,
  phase: {
    name: "team_vote",
    teamIds: [PLAYER_IDS.wren, PLAYER_IDS.mira, PLAYER_IDS.bram],
    votedIds: [
      PLAYER_IDS.ansel,
      PLAYER_IDS.tobias,
      PLAYER_IDS.kay,
      PLAYER_IDS.wren,
    ],
    yourVote: "approve",
  },
};

const approved = onScreen(tableViews.reveal);

const cardPlayed: GameView = {
  ...approved,
  phase: {
    name: "quest",
    teamIds: [PLAYER_IDS.wren, PLAYER_IDS.mira, PLAYER_IDS.bram],
    playedIds: [PLAYER_IDS.wren],
    playedCount: 1,
    onTeam: true,
    yourCard: "success",
  },
};

const ladyBase: GameView = {
  ...onScreen(tableViews.result),
  settings: { ...tableViews.result.settings, ladyOfTheLake: true },
  ladyHolderId: PLAYER_IDS.wren,
};

const ladyPick: GameView = {
  ...ladyBase,
  phase: {
    name: "lady",
    holderId: PLAYER_IDS.wren,
    eligibleIds: [
      PLAYER_IDS.ansel,
      PLAYER_IDS.mira,
      PLAYER_IDS.tobias,
      PLAYER_IDS.isolde,
      PLAYER_IDS.kay,
      PLAYER_IDS.bram,
    ],
  },
};

const ladyAnswered: GameView = {
  ...ladyBase,
  ladyHolderId: PLAYER_IDS.kay,
  ladyLog: [{ holderId: PLAYER_IDS.wren, targetId: PLAYER_IDS.kay }],
  you: {
    ...ladyBase.you,
    ladyResults: [{ playerId: PLAYER_IDS.kay, alignment: "evil" }],
  },
};

const assassinPick: GameView = {
  ...onScreen(assassinationView(true)),
  phase: {
    name: "assassination",
    assassinId: PLAYER_IDS.wren,
    candidateIds: [
      PLAYER_IDS.ansel,
      PLAYER_IDS.mira,
      PLAYER_IDS.tobias,
      PLAYER_IDS.isolde,
    ],
  },
};

async function shot(page: Page, name: string, width = 390): Promise<void> {
  await finishTransitions(page);
  await page.evaluate(() => document.fonts.ready);
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

  expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({
    path: path.join(OUT, `${name}-${width}.jpg`),
    type: "jpeg",
    quality: 82,
    fullPage: true,
  });
}

test.describe("controller 390", { tag: "@6f-controller" }, () => {
  test("role reveal, before and after", async ({ browser }) => {
    const { page } = await newPlayer(browser, PHONE);
    const room = await mockedRoom(page, roleBefore, {
      clock: "frozen",
      scene: false,
    });
    const controller = page.getByTestId("controller");

    await expect(controller).toHaveAttribute("data-controller", "role_reveal");
    await expect(page.locator("[data-stage-host]")).toHaveCount(0);
    await shot(page, "role-before");
    room.send(roleAfter);
    await expect(page.locator("[data-eyes-up]")).toBeVisible();
    await shot(page, "role-after");
  });

  test("the leader picks and the others wait", async ({ browser }) => {
    const { page } = await newPlayer(browser, PHONE);
    const room = await mockedRoom(page, picking, {
      clock: "frozen",
      scene: false,
    });

    await expect(page.getByRole("list", { name: "Team" })).toBeVisible();
    await shot(page, "leader-picking");
    room.send(waitingForLeader);
    await expect(page.getByText("Kay is choosing a team.")).toBeVisible();
    await shot(page, "waiting-for-leader");
  });

  test("the role card held, with its tip", async ({ browser }) => {
    const { page } = await newPlayer(browser, PHONE);

    await mockedRoom(page, picking, { clock: "frozen", scene: false });
    const peek = page.locator("button[data-role-peek]");
    const box = await peek.boundingBox();

    if (!box) {
      throw new Error("No role button to hold");
    }

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(page.locator("[data-role-tip]")).toBeVisible();
    await shot(page, "role-tip-held");
    await page.mouse.up();
  });

  test("vote, locked, the hold, the result and the quest cards", async ({
    browser,
  }) => {
    const { page } = await newPlayer(browser, PHONE);
    const room = await mockedRoom(page, voting, {
      clock: "frozen",
      scene: false,
    });

    await expect(page.locator("[data-vote-choices]")).toBeVisible();
    await shot(page, "vote");
    room.send(voteLocked);
    await expect(page.getByText("Vote locked.")).toBeVisible();
    await shot(page, "vote-locked");
    room.send(approved);
    await expect(page.getByTestId("controller")).toHaveAttribute(
      "data-holding",
      "vote",
    );
    await expect(page.locator("[data-result-line]")).toHaveCount(0);
    await shot(page, "hold");
    await page.clock.fastForward(BIG_SCREEN_REVEAL.vote);
    await expect(page.locator("[data-result-line='approve']")).toHaveText(
      "Team approved, 5 to 2",
    );
    await shot(page, "result-line");
    await page.getByRole("button", { name: "Show my cards" }).click();
    await expect(page.locator("[data-hand='open']")).toBeVisible();
    await shot(page, "quest-cards");
    room.send(cardPlayed);
    await expect(page.getByText("Card played.")).toBeVisible();
    await shot(page, "card-played");
  });

  test("the Lady's holder picks, then holds to read the answer", async ({
    browser,
  }) => {
    const { page } = await newPlayer(browser, PHONE);
    const room = await mockedRoom(page, ladyPick, {
      clock: "frozen",
      scene: false,
    });

    await page.locator(`[data-lady-row='${PLAYER_IDS.kay}']`).click();
    await shot(page, "lady-pick");
    room.send(ladyAnswered);
    const answer = page.locator(".sl-lady-reveal");

    await expect(answer).toBeVisible();
    await shot(page, "lady-answer");
    await answer.scrollIntoViewIfNeeded();
    const box = await answer.boundingBox();

    if (!box) {
      throw new Error("No answer to hold");
    }

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(answer).toHaveAttribute("aria-pressed", "true");
    await shot(page, "lady-answer-held");
    await page.mouse.up();
  });

  test("the Assassin picks, everyone else looks up", async ({ browser }) => {
    const assassin = await newPlayer(browser, PHONE);

    await mockedRoom(assassin.page, assassinPick, {
      clock: "frozen",
      scene: false,
    });
    await assassin.page
      .getByRole("list", { name: "Candidates" })
      .getByRole("button", { name: "Mira" })
      .click();
    await shot(assassin.page, "assassin-pick");

    const other = await newPlayer(browser, PHONE);

    await mockedRoom(other.page, onScreen(assassinationView(false)), {
      clock: "frozen",
      scene: false,
    });
    await expect(other.page.locator("[data-eyes-up]")).toBeVisible();
    await shot(other.page, "assassination-others");
  });

  test("the table-here switch, on the table", async ({ browser }) => {
    const { page } = await newPlayer(browser, PHONE);

    await page.addInitScript((key) => {
      window.localStorage.setItem(key, "on");
    }, TABLE_HERE_KEY);
    await mockedRoom(page, picking, { clock: "frozen" });
    await expect(page.locator("main[data-step='team_building']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await openMenu(page);
    const toggle = page.getByRole("switch", { name: "Show the table here" });

    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await shot(page, "table-here-on");
  });
});

test.describe("controller round 390", { tag: "@6f-controller" }, () => {
  test("one round on a controller", async ({ browser }) => {
    test.setTimeout(180_000);
    const { page } = await newPlayer(browser, PHONE);
    const room = await mockedRoom(page, picking, { scene: false });
    const team = page.getByRole("list", { name: "Team" });

    await team.getByRole("button", { name: /^Bram/ }).click();
    await page.getByRole("button", { name: "Propose this team" }).click();
    room.send(voting);
    await page.getByRole("button", { name: "Approve" }).click();
    room.send(voteLocked);
    await expect(page.getByText("Vote locked.")).toBeVisible();
    room.send(approved);
    await expect(page.locator("[data-eyes-up]")).toBeVisible();
    await expect(page.locator("[data-result-line='approve']")).toBeVisible({
      timeout: BIG_SCREEN_REVEAL.vote + 5000,
    });
    await page.getByRole("button", { name: "Show my cards" }).click();
    await page.getByRole("button", { name: "Success", exact: true }).click();
    room.send(cardPlayed);
    await expect(page.getByText("Card played.")).toBeVisible();
    room.send(onScreen(tableViews.result));
    await expect(page.locator("[data-eyes-up]")).toBeVisible();
    await expect(page.locator("[data-result-line='fail']")).toBeVisible({
      timeout: BIG_SCREEN_REVEAL.quest + 5000,
    });
    const video = page.video();

    await page.context().close();

    if (video) {
      renameSync(await video.path(), test.info().outputPath("video.webm"));
    }
  });
});

for (const width of [390, 1440] as const) {
  test.describe(`controller over ${width}`, { tag: "@6f-controller" }, () => {
    for (const host of [true, false]) {
      test(`game over, ${host ? "host" : "not the host"}`, async ({
        browser,
      }) => {
        const { page } = await newPlayer(browser, phoneOrDesk(width));
        const room = await mockedRoom(page, onScreen(assassinationView(host)), {
          clock: "frozen",
          scene: false,
        });

        room.send(onScreen(endingView("miss", host)));
        await expect(page.getByTestId("controller")).toHaveAttribute(
          "data-holding",
          "ending",
        );
        await page.clock.fastForward(ENDING_MS);
        await expect(page.locator("[data-result-line='good']")).toHaveText(
          "Good wins",
        );
        await expect(
          page.getByRole("button", { name: "Leave room" }),
        ).toBeVisible();
        await shot(page, host ? "game-over-host" : "game-over-others", width);
      });
    }
  });

  test.describe(`controller attach ${width}`, { tag: "@6f-controller" }, () => {
    test("result stays", async ({ browser }) => {
      const { page } = await newPlayer(browser, phoneOrDesk(width));
      const room = await mockedRoom(page, tableViews.vote, {
        clock: true,
        scene: false,
      });

      await page.getByRole("button", { name: "Approve", exact: true }).click();
      await holdClock(page);
      room.send(tableViews.reveal);
      const result = page.locator("[data-vote-reveal='approved']");

      await expect(result).toBeVisible(STAGE_TIMEOUT);
      await page.clock.fastForward(REVEAL_TIMELINE.end);
      await shot(page, "attach-before", width);
      room.send(onScreen(tableViews.reveal));
      await expect(result).toBeVisible();
      await expect(page.getByTestId("controller")).toHaveCount(0);
      await shot(page, "attach-result-stays", width);
      await page.clock.fastForward(REVEAL_TIMELINE.rest - REVEAL_TIMELINE.end);
      await expect(result).toHaveCount(0);
      await page.clock.fastForward(
        BIG_SCREEN_REVEAL.vote - REVEAL_TIMELINE.rest,
      );
      await expect(page.getByTestId("controller")).toHaveAttribute(
        "data-controller",
        "quest",
      );
      await shot(page, "attach-after-result", width);
      const video = page.video();

      await page.context().close();

      if (video) {
        renameSync(await video.path(), test.info().outputPath("video.webm"));
      }
    });
  });
}
