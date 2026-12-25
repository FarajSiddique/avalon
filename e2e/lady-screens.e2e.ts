import { expect, test, type Page } from "@playwright/test";
import {
  continueFrom,
  hiddenTitle,
  questTableKeeping,
  round,
  type Seat,
} from "./quest-table";
import {
  countActions,
  examineButton,
  examineOnPage,
  finishAnswer,
  holdFor,
  isEvil,
  LADY_TITLE,
  ladyRow,
  ladyTable,
  openSection,
} from "./lady-table";
import {
  closePlayers,
  holdClock,
  openGamePage,
  releaseClock,
  STAGE_TIMEOUT,
} from "./room-helpers";

test.afterEach(closePlayers);

const VIEWPORT = { viewport: { width: 390, height: 844 } };
const ANSWER = /is (Good|Evil)\./;

async function domText(page: Page): Promise<string> {
  return page.evaluate(() => document.body.textContent ?? "");
}

async function expectNoAnswer(pages: ReadonlyArray<Page>): Promise<void> {
  for (const page of pages) {
    expect(await domText(page)).not.toMatch(ANSWER);
  }
}

async function pageHtml(page: Page, names: ReadonlyArray<string>) {
  const html = await page.evaluate(() => {
    const body = document.createElement("div");

    body.innerHTML = document.body.innerHTML;

    for (const node of body.querySelectorAll(
      "canvas, script, style, noscript, .sl-name-tag__you",
    )) {
      node.remove();
    }

    for (const node of body.querySelectorAll("[data-known-evil]")) {
      node.querySelector(":scope > svg")?.remove();

      for (const label of node.querySelectorAll(".sr-only")) {
        if (label.textContent === ", Evil") {
          label.remove();
        }
      }

      node.classList.remove("text-evil");
      node.removeAttribute("data-known-evil");
    }

    for (const node of body.querySelectorAll("[style]")) {
      node.removeAttribute("style");
    }

    const comments = document.createTreeWalker(body, NodeFilter.SHOW_COMMENT);
    const found: Array<Node> = [];

    while (comments.nextNode()) {
      found.push(comments.currentNode);
    }

    for (const node of found) {
      node.parentNode?.removeChild(node);
    }

    return body.innerHTML;
  });

  return names
    .reduce((text, name) => text.replaceAll(name, "NAME"), html)
    .replaceAll('<span class="sr-only"> (you)</span>', "")
    .replaceAll(/, Evil\b/g, "")
    .replaceAll(/\s?\(you\)/g, "")
    .replaceAll("You lead.", "NAME leads.")
    .replaceAll(/\byou\b/g, "NAME");
}

async function expectSamePages(good: Page, evil: Page, names: Array<string>) {
  expect(await pageHtml(good, names)).toBe(await pageHtml(evil, names));
}

async function expectTarget(page: Page, selector: string): Promise<void> {
  for (const box of await page.locator(selector).all()) {
    const size = await box.boundingBox();

    expect(size?.width ?? 0, selector).toBeGreaterThanOrEqual(44);
    expect(size?.height ?? 0, selector).toBeGreaterThanOrEqual(44);
  }
}

test(
  "the Lady examines three times through the screens, and only the holder learns the answer",
  {
    tag: [
      "@5c-check-1",
      "@5c-check-2",
      "@5c-check-3",
      "@5c-check-4",
      "@5c-check-5",
      "@5c-check-6",
      "@5c-check-7",
      "@5c-check-9",
    ],
  },
  async ({ browser }) => {
    test.setTimeout(900_000);
    const t = await ladyTable(browser, VIEWPORT);
    const { code } = t;
    const sentBy = new Map<Page, () => number>();

    const open = async (seat: Seat, step: string) => {
      const page = await seat.context.newPage();

      sentBy.set(page, countActions(page));
      await page.goto(`/room/${code}`);
      await expect(page.locator(`main[data-step='${step}']`)).toBeVisible(
        STAGE_TIMEOUT,
      );

      return page;
    };

    const sent = (page: Page) => sentBy.get(page)?.() ?? 0;

    await t.confirmAll();
    await t.quest(0, 0);
    await t.quest(1, 1);

    const first = await t.holder();
    const [target] = await t.eligible();

    if (!target) {
      throw new Error("Nobody to examine");
    }

    const watchers = t.seats.filter((s) => s !== first && s !== target);
    const good = watchers.find((s) => !isEvil(s));
    const evil = watchers.find(isEvil);

    if (!good || !evil) {
      throw new Error("A Good and an Evil watcher");
    }

    const holderPage = await open(first, "lady");
    const goodPage = await open(good, "lady");
    const evilPage = await open(evil, "lady");
    const targetPage = await open(target, "lady");

    for (const page of [holderPage, goodPage, evilPage]) {
      await expect.poll(() => hiddenTitle(page)).toBe(LADY_TITLE);
    }

    const masked = [good.name, evil.name];

    await expect(round(goodPage)).toContainText(
      `${first.name} holds the Lady and is choosing who to examine.`,
    );
    await expectSamePages(goodPage, evilPage, masked);

    const own = ladyRow(holderPage, first);

    await expect(own).toHaveAttribute("aria-disabled", "true");
    await expect(own).toContainText("You hold the Lady");
    await own.click({ force: true });
    await expect(own).not.toHaveAttribute("aria-pressed");
    await expectTarget(holderPage, "[data-lady-row]");

    const ownTag = holderPage.locator(`button[data-tag='${first.id}']`);

    await expect(ownTag).toHaveAttribute("aria-disabled", "true");
    await expect(ownTag).toHaveAccessibleName(/You hold the Lady$/);
    await ownTag.focus();
    await holderPage.keyboard.press("Enter");
    await expect(
      round(holderPage).getByRole("button", { name: "Choose a player" }),
    ).toBeDisabled();

    await ladyRow(holderPage, target).click();
    await expect(ladyRow(holderPage, target)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(examineButton(holderPage)).toHaveAccessibleName(
      `Examine ${target.name}`,
    );
    await expect(
      holderPage.locator(`button[data-tag='${target.id}']`),
    ).toHaveAttribute("aria-pressed", "true");
    await expectTarget(holderPage, "button[aria-label^='Examine ']");

    await examineButton(holderPage).click();
    await holderPage.emulateMedia({ reducedMotion: "no-preference" });
    const sweep = (settle: boolean) =>
      examineButton(holderPage).evaluate((button, end) => {
        const transitions = button
          .getAnimations()
          .filter(
            (animation): animation is CSSTransition =>
              "transitionProperty" in animation &&
              animation.transitionProperty === "--hold-progress",
          );
        const timing = transitions.map((transition) => {
          const { duration, easing } = transition.effect?.getTiming() ?? {};

          return { duration: Number(duration), easing };
        });

        if (end) {
          for (const transition of transitions) {
            transition.finish();
          }
        }

        const style = getComputedStyle(button);
        const properties = style.transitionProperty.split(", ");
        const durations = style.transitionDuration.split(", ");

        return {
          timing,
          empties: durations[properties.indexOf("--hold-progress")],
          filled: style.getPropertyValue("--hold-progress"),
        };
      }, settle);

    await examineButton(holderPage).hover();
    await holderPage.mouse.down();
    await expect(examineButton(holderPage)).toHaveAttribute("data-holding");
    const holding = await sweep(false);

    await holderPage.mouse.up();
    await expect(examineButton(holderPage)).not.toHaveAttribute("data-holding");
    const released = await sweep(true);

    expect(holding.timing).toEqual([{ duration: 1000, easing: "linear" }]);
    expect(released.empties).toBe("0.16s");
    expect(released.filled).toBe("0%");
    await holderPage.emulateMedia({ reducedMotion: "reduce" });
    await holderPage.waitForTimeout(600);
    expect(sent(holderPage)).toBe(0);
    expect((await t.now()).phase?.name).toBe("lady");

    await expectNoAnswer([holderPage]);

    for (const page of [goodPage, evilPage, targetPage]) {
      await holdClock(page);
    }

    await holdFor(holderPage, examineButton(holderPage), 1300);
    await expect(holderPage.locator("[data-lady-layer]")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await expect.poll(() => sent(holderPage)).toBe(1);

    await expectNoAnswer([holderPage]);
    const cover = holderPage.locator("[data-lady-layer] .sl-lady-reveal");

    await expectTarget(holderPage, "[data-lady-layer] .sl-lady-reveal");
    const box = await cover.boundingBox();

    if (!box) {
      throw new Error("No answer to hold");
    }

    await holderPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await holderPage.mouse.down();
    await expect(holderPage.locator("[data-lady-answer]")).toContainText(
      `${target.name} is ${isEvil(target) ? "Evil" : "Good"}.`,
    );
    await holderPage.mouse.up();
    await expect(holderPage.locator("[data-lady-answer]")).toHaveCount(0);
    await expectNoAnswer([holderPage]);

    await expect(targetPage.locator("[data-lady-line]")).toBeVisible(
      STAGE_TIMEOUT,
    );

    for (const page of [goodPage, evilPage]) {
      await expect(page.locator("[data-lady-line]")).toContainText(
        `${first.name} examined ${target.name}.`,
        STAGE_TIMEOUT,
      );
      await expect(page.locator("[data-lady-findings]")).toHaveCount(0);
    }

    await expectNoAnswer([goodPage, evilPage, targetPage]);
    await releaseClock(targetPage);
    await targetPage.close();
    await expect(goodPage.locator("[data-lady-line] button")).toHaveCount(0);
    await expectSamePages(goodPage, evilPage, masked);

    await continueFrom(holderPage, "[data-lady-layer]");
    await expect(holderPage.locator("[data-lady-line]")).toContainText(
      `You examined ${target.name}.`,
    );
    await expect(holderPage.locator("[data-lady-line] button")).toHaveCount(0);
    await expectNoAnswer([holderPage]);
    await continueFrom(holderPage, "[data-lady-line]");

    const { leaderId } = await t.now();

    await t.act(t.byId(leaderId), {
      type: "draft_team",
      playerIds: [leaderId],
    });

    for (const page of [goodPage, evilPage]) {
      await releaseClock(page);
      await expect(page.locator("[data-lady-line]")).toHaveCount(
        0,
        STAGE_TIMEOUT,
      );
    }

    for (const page of [holderPage, goodPage, evilPage]) {
      await page.close();
    }

    const held = new Set([first]);
    let compared = 0;

    const examineAfter = async (index: number, fails: number) => {
      await t.quest(index, fails);
      const holder = await t.holder();
      const page = await open(holder, "lady");
      const [next] = await t.eligible();

      if (!next) {
        throw new Error("Nobody to examine");
      }

      held.add(holder);
      const { leaderId } = await t.now();
      const others = t.seats.filter(
        (s) => !held.has(s) && s !== next && s.id !== leaderId,
      );
      const pair = [others.find((s) => !isEvil(s)), others.find(isEvil)];
      const [g, e] = pair;
      const watching =
        g && e ? [await open(g, "lady"), await open(e, "lady")] : [];

      const before = ladyRow(page, first);

      await expect(before).toHaveAttribute("aria-disabled", "true");
      await expect(before).toContainText(
        "Held the Lady before. Can't be examined.",
      );
      const [gPage, ePage] = watching;

      if (g && e && gPage && ePage) {
        await expectSamePages(gPage, ePage, [g.name, e.name]);
      }

      const examined = await open(next, "lady");

      await examineOnPage(page, next);
      await expectNoAnswer([page]);

      for (const watcher of [...watching, examined]) {
        await expect(watcher.locator("[data-lady-line]")).toBeVisible(
          STAGE_TIMEOUT,
        );
      }

      await expectNoAnswer([...watching, examined]);
      await examined.close();

      if (g && e && gPage && ePage) {
        await expectSamePages(gPage, ePage, [g.name, e.name]);
        compared += 1;

        for (const watcher of watching) {
          await watcher.close();
        }
      }

      await finishAnswer(page);

      return { holder, page, next };
    };

    const second = await examineAfter(2, 0);

    await second.page.close();
    const third = await examineAfter(3, 2);

    await third.page.reload();
    await expect(
      third.page.locator("main[data-step='team_building']"),
    ).toBeVisible(STAGE_TIMEOUT);
    await expect(third.page.locator("[data-lady-layer]")).toHaveCount(0);
    await expect(third.page.locator("[data-lady-line]")).toHaveCount(0);

    await openSection(third.page, /^Your findings/);
    const findings = third.page.locator("[data-lady-findings]");

    await expectTarget(third.page, "[data-lady-findings]");
    await findings.scrollIntoViewIfNeeded();
    await third.page.waitForTimeout(400);
    const fBox = await findings.boundingBox();

    if (!fBox) {
      throw new Error("No findings to hold");
    }

    await expect(findings).not.toContainText(third.next.name);
    await third.page.mouse.move(
      fBox.x + fBox.width / 2,
      fBox.y + fBox.height / 2,
    );
    await third.page.mouse.down();
    await expect(findings).toContainText(
      `${third.next.name}${isEvil(third.next) ? "Evil" : "Good"}`,
    );
    await third.page.mouse.up();
    await expect(findings).not.toContainText(third.next.name);

    const watcher = await open(good, "team_building");

    for (const page of [third.page, watcher]) {
      await openSection(page, /^The Lady.s record/);
      await expect(page.locator("[data-lady-record] li")).toHaveCount(3);
      expect(await page.locator("[data-lady-record]").innerText()).not.toMatch(
        ANSWER,
      );
      await expectTarget(page, "[data-section='lady'] h2 button");
    }

    await expectTarget(third.page, "[data-section='findings'] h2 button");
    await expectNoAnswer([watcher]);

    expect((await t.now()).ladyLog).toHaveLength(3);
    expect(compared).toBeGreaterThan(0);

    await t.quest(4, 0);
    await t.phase("assassination");
    const assassin = t.evils.find((s) => s.role === "assassin");

    if (!assassin) {
      throw new Error("No Assassin");
    }

    await t.act(assassin, { type: "assassinate", targetId: good.id });
    await t.phase("game_over");
    const after = await open(good, "game_over");

    await expect(after.locator("[data-tag]").first()).toBeVisible();
    await expect(after.locator("[data-lady-tag]")).toHaveCount(0);
    expect((await t.now()).ladyLog).toHaveLength(3);
  },
);

test(
  "the holder's seat tags are at least 44×44",
  {
    tag: "@5c-check-9",
    annotation: {
      type: "issue",
      description: "https://github.com/FarajSiddique/avalon/issues/137",
    },
  },
  async ({ browser }) => {
    test.fail();
    test.setTimeout(300_000);
    const t = await ladyTable(browser, VIEWPORT);

    await t.confirmAll();
    await t.quest(0, 0);
    await t.quest(1, 1);
    const page = await openGamePage(await t.holder(), t.code);

    await expect(page.locator("button[data-tag]").first()).toBeVisible(
      STAGE_TIMEOUT,
    );
    await expectTarget(page, "button[data-tag]");
  },
);

test(
  "with the Lady off there is no tag, no record and no findings",
  { tag: "@5c-check-10" },
  async ({ browser }) => {
    test.setTimeout(300_000);
    const t = await questTableKeeping(browser, VIEWPORT, () => false);
    const [seat] = t.seats;

    if (!seat) {
      throw new Error("No seat");
    }

    await t.confirmAll();
    const page = await openGamePage(seat, t.code);

    await expect(page.locator("main[data-step='team_building']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await expect(page.locator("[data-lady-tag]")).toHaveCount(0);
    await expect(page.locator("[data-section='lady']")).toHaveCount(0);
    await expect(page.locator("[data-section='findings']")).toHaveCount(0);
    expect((await t.now()).ladyHolderId ?? null).toBeNull();
  },
);
