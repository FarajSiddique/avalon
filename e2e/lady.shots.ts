import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
} from "@playwright/test";
import { capturer, VIEWPORTS } from "./game-capture";
import {
  droppingAfterExamine,
  examineButton,
  examineOnPage,
  finishAnswer,
  isEvil,
  ladyRow,
  ladyTable,
  openSection,
} from "./lady-table";
import { continueFrom, round, type Seat } from "./quest-table";
import {
  closePlayers,
  currentView,
  holdClock,
  openGamePage,
  STAGE_TIMEOUT,
} from "./room-helpers";

test.afterEach(closePlayers);

type Viewport = (typeof VIEWPORTS)[number];
type Capture = ReturnType<typeof capturer>;

function answerName(target: Seat): string {
  return isEvil(target) ? "54-lady-answer-evil" : "53-lady-answer-good";
}

async function holding(
  page: Page,
  selector: string,
  shown: string,
  captures: ReadonlyArray<[Capture, string]>,
): Promise<void> {
  const target = page.locator(selector);

  for (const [capture, name] of captures) {
    await target.hover(STAGE_TIMEOUT);
    await page.mouse.down();
    await expect(page.locator(shown).first()).toBeVisible(STAGE_TIMEOUT);
    await capture(page, name, () => page.waitForTimeout(400));
    await page.mouse.up();
  }
}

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

async function ladyShots(browser: Browser, viewport: Viewport) {
  const full = capturer(viewport.width, false);
  const still = capturer(viewport.width, true);

  const both = async (page: Page, name: string) => {
    await still(page, name);
    await full(page, name);
  };

  const t = await ladyTable(browser, {
    viewport,
    deviceScaleFactor: viewport.width < 600 ? 2 : 1,
  });

  const answer = async (page: Page, target: Seat) => {
    const name = answerName(target);

    await holding(
      page,
      "[data-lady-layer] .sl-lady-reveal",
      "[data-lady-answer]",
      [
        [still, name],
        [full, name],
      ],
    );
  };

  return { ...t, both, still, full, answer };
}

for (const viewport of VIEWPORTS) {
  test.describe(`lady ${viewport.width}`, { tag: "@5c-lady" }, () => {
    test("5c the holder examines", async ({ browser }) => {
      test.setTimeout(600_000);
      const t = await ladyShots(browser, viewport);
      const { code, both, still, full } = t;

      await t.confirmAll();
      await t.quest(0, 0);
      await t.quest(1, 1);
      const first = await t.holder();
      const [firstTarget] = await t.eligible();

      if (!firstTarget) {
        throw new Error("Nobody to examine");
      }

      await t.act(first, { type: "lady_examine", targetId: firstTarget.id });
      await t.quest(2, 0);

      const holder = await t.holder();
      const eligible = await t.eligible();
      const target = eligible.find(isEvil) ?? eligible[0];
      const others = t.seats.filter(
        (s) => s !== holder && s !== target && s !== first,
      );
      const good = others.find((s) => !isEvil(s));
      const evil = others.find(isEvil);

      if (!target || !good || !evil) {
        throw new Error("A target, a Good watcher and an Evil watcher");
      }

      const goodPage = await t.open(good, "lady");

      await both(goodPage, "46-lady-wait-good");
      const evilPage = await t.open(evil, "lady");

      await both(evilPage, "47-lady-wait-evil");
      await evilPage.close();

      const heldBack = async () => {
        const page = await holder.context.newPage();

        await page.routeWebSocket(/\/api\/socket\//, (socket) => {
          const server = socket.connectToServer();

          socket.onMessage((message) => {
            if (!String(message).includes('"lady_examine"')) {
              server.send(message);
            }
          });
        });
        await page.goto(`/room/${code}`);
        await expect(page.locator("main[data-step='lady']")).toBeVisible(
          STAGE_TIMEOUT,
        );

        return page;
      };

      const pick = async (page: Page) => {
        await ladyRow(page, target).click();
        await expect(ladyRow(page, target)).toHaveAttribute(
          "aria-pressed",
          "true",
        );
      };

      const hit = await heldBack();

      await expect(ladyRow(hit, first)).toContainText("Held the Lady before");
      await both(hit, "48-lady-holder-pick");
      await pick(hit);
      await both(hit, "49-lady-holder-picked");

      for (const capture of [still, full]) {
        const page = capture === still ? hit : await heldBack();

        await pick(page);

        if (capture === full) {
          await page.emulateMedia({ reducedMotion: "no-preference" });
          await page.waitForTimeout(1200);
        }

        const button = examineButton(page);
        const box = await button.boundingBox();

        if (!box) {
          throw new Error("No Examine button");
        }

        await page.clock.install();
        await holdClock(page);

        try {
          await freezeHoldFillAt(button, HALF_HOLD_MS);
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.down();
          await expect(button).toHaveAttribute(
            "data-holding",
            "",
            STAGE_TIMEOUT,
          );
          await page.clock.fastForward(HALF_HOLD_MS);
          await settleHoldButton(button, HALF_HOLD_MS);

          if (capture === still) {
            await expect(button).toContainText("Hold… 50%");
          } else {
            await expect
              .poll(() => holdFill(button))
              .toEqual({ progress: "50%", paused: true });
          }

          await capture(page, "50-lady-holder-confirm", async () => {});
          await expect(button).toHaveAttribute("data-holding", "");
        } finally {
          try {
            await page.mouse.up();
          } finally {
            await page.clock.resume();
          }
        }

        await page.close();
      }

      expect((await t.now()).phase?.name).toBe("lady");

      const holderPage = await t.open(holder, "lady");

      await holderPage.reload();
      await expect(holderPage.locator("main[data-step='lady']")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await both(holderPage, "51-lady-reload-holder");

      const targetPage = await t.open(target, "lady");

      await holdClock(goodPage);
      await holdClock(targetPage);
      await examineOnPage(holderPage, target);
      await both(holderPage, "52-lady-answer-covered");
      await t.answer(holderPage, target);

      await expect(goodPage.locator("[data-lady-line]")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await both(goodPage, "55-lady-public-line");
      await expect(targetPage.locator("[data-lady-line]")).toContainText(
        "You hold the Lady now",
        STAGE_TIMEOUT,
      );
      await both(targetPage, "56-lady-public-line-new-holder");
      await goodPage.clock.resume();
      await targetPage.clock.resume();
    });

    test("5c a Good answer, the holder away, the record and findings", async ({
      browser,
    }) => {
      test.setTimeout(600_000);
      const t = await ladyShots(browser, viewport);
      const { code, both, still, full } = t;

      await t.confirmAll();
      await t.quest(0, 0);
      await t.quest(1, 1);
      const first = await t.holder();
      const good = (await t.eligible()).find((s) => !isEvil(s));

      if (!good) {
        throw new Error("A Good player to examine");
      }

      const firstPage = await t.open(first, "lady");

      await examineOnPage(firstPage, good);
      await t.answer(firstPage, good);
      await finishAnswer(firstPage);
      await firstPage.close();

      await t.quest(2, 0);
      const second = await t.holder();
      const [secondTarget] = await t.eligible();

      if (!secondTarget) {
        throw new Error("Nobody to examine");
      }

      const dropping = await droppingAfterExamine(second, code);

      await examineOnPage(dropping.page, secondTarget);
      expect(dropping.dropped()).toBe(true);
      await both(dropping.page, "60-lady-answer-after-reconnect");
      await continueFrom(dropping.page, "[data-lady-layer]");
      await dropping.page.close();
      await t.quest(3, 2);

      const third = await t.holder();
      const [thirdTarget] = await t.eligible();
      const watcher = t.seats.find((s) => s !== third && s !== thirdTarget);

      if (!thirdTarget || !watcher) {
        throw new Error("A target and a watcher");
      }

      const watcherPage = await t.open(watcher, "lady");

      await third.held.close();
      await expect(round(watcherPage)).toContainText(
        `${third.name} (away)`,
        STAGE_TIMEOUT,
      );
      await both(watcherPage, "57-lady-holder-away");

      const thirdPage = await openGamePage(third, code);

      await expect(thirdPage.locator("main[data-step='lady']")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await holdClock(watcherPage);
      await examineOnPage(thirdPage, thirdTarget);
      await finishAnswer(thirdPage);
      await expect(watcherPage.locator("[data-lady-line]")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await watcherPage.clock.resume();
      await expect(watcherPage.locator("[data-lady-line]")).toHaveCount(
        0,
        STAGE_TIMEOUT,
      );

      await expect
        .poll(async () => (await currentView(watcher.held, code))?.ladyLog)
        .toHaveLength(3);
      await openSection(watcherPage, /^The Lady.s record/);
      await expect(watcherPage.locator("[data-lady-record] li")).toHaveCount(3);
      await watcherPage.locator("[data-lady-record]").scrollIntoViewIfNeeded();
      await both(watcherPage, "58-lady-record-open");

      await thirdPage.reload();
      await expect(
        thirdPage.locator("main[data-step='team_building']"),
      ).toBeVisible(STAGE_TIMEOUT);
      await openSection(thirdPage, /^Your findings/);
      await holding(
        thirdPage,
        "[data-lady-findings]",
        "[data-lady-findings] li",
        [
          [still, "59-lady-findings-held"],
          [full, "59-lady-findings-held"],
        ],
      );
    });
  });
}
