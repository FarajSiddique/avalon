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
} from "./lady-table";
import { closePlayers, openGamePage, STAGE_TIMEOUT } from "./room-helpers";

test.afterEach(closePlayers);

const VIEWPORT = { viewport: { width: 390, height: 844 } };
const ANSWER = /is (Good|Evil)\./;

async function bodyText(page: Page): Promise<string> {
  return page.locator("body").innerText();
}

async function roundHtml(page: Page): Promise<string> {
  const html = await round(page).innerHTML();

  return html.replaceAll('<span class="sr-only"> (you)</span>', "");
}

async function expectTarget(page: Page, selector: string): Promise<void> {
  for (const box of await page.locator(selector).all()) {
    const size = await box.boundingBox();

    expect(size?.width ?? 0, selector).toBeGreaterThanOrEqual(44);
    expect(size?.height ?? 0, selector).toBeGreaterThanOrEqual(44);
  }
}

async function section(page: Page, title: RegExp): Promise<void> {
  const button = page.getByRole("button", { name: title });

  if ((await button.getAttribute("aria-expanded")) !== "true") {
    await button.click();
  }

  await expect(button).toHaveAttribute("aria-expanded", "true");
}

test("the Lady examines three times through the screens, and only the holder learns the answer", async ({
  browser,
}) => {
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

  for (const page of [holderPage, goodPage, evilPage]) {
    await expect.poll(() => hiddenTitle(page)).toBe(LADY_TITLE);
  }

  await expect(round(goodPage)).toContainText(
    `${first.name} holds the Lady and is choosing who to examine.`,
  );
  expect(await roundHtml(goodPage)).toBe(await roundHtml(evilPage));

  const own = ladyRow(holderPage, first);

  await expect(own).toHaveAttribute("aria-disabled", "true");
  await expect(own).toContainText("You hold the Lady");
  await own.click({ force: true });
  await expect(own).not.toHaveAttribute("aria-pressed");
  await expectTarget(holderPage, "[data-lady-row]");

  await ladyRow(holderPage, target).click();
  await expect(ladyRow(holderPage, target)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(examineButton(holderPage)).toHaveAccessibleName(
    `Examine ${target.name}`,
  );
  await expectTarget(holderPage, "button[aria-label^='Examine ']");

  await examineButton(holderPage).click();
  await holdFor(holderPage, examineButton(holderPage), 500);
  await holderPage.waitForTimeout(600);
  expect(sent(holderPage)).toBe(0);
  expect((await t.now()).phase?.name).toBe("lady");

  expect(await bodyText(holderPage)).not.toMatch(ANSWER);
  await holdFor(holderPage, examineButton(holderPage), 1300);
  await expect(holderPage.locator("[data-lady-layer]")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await expect.poll(() => sent(holderPage)).toBe(1);

  expect(await bodyText(holderPage)).not.toMatch(ANSWER);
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
  expect(await bodyText(holderPage)).not.toMatch(ANSWER);

  for (const page of [goodPage, evilPage]) {
    await expect(page.locator("[data-lady-line]")).toContainText(
      `${first.name} examined ${target.name}.`,
      STAGE_TIMEOUT,
    );
    expect(await bodyText(page)).not.toMatch(ANSWER);
    await expect(page.locator("[data-lady-findings]")).toHaveCount(0);
  }

  expect(await roundHtml(goodPage)).toBe(await roundHtml(evilPage));

  await continueFrom(holderPage, "[data-lady-layer]");
  await expect(holderPage.locator("[data-lady-line]")).toContainText(
    `You examined ${target.name}.`,
  );
  await continueFrom(holderPage, "[data-lady-line]");

  for (const page of [goodPage, evilPage]) {
    await continueFrom(page, "[data-lady-line]");
  }

  for (const page of [holderPage, goodPage, evilPage]) {
    await page.close();
  }

  const examineAfter = async (index: number, fails: number) => {
    await t.quest(index, fails);
    const holder = await t.holder();
    const page = await open(holder, "lady");
    const [next] = await t.eligible();

    if (!next) {
      throw new Error("Nobody to examine");
    }

    const before = ladyRow(page, first);

    await expect(before).toHaveAttribute("aria-disabled", "true");
    await expect(before).toContainText(
      "Held the Lady before. Can't be examined.",
    );
    await examineOnPage(page, next);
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

  await section(third.page, /^Your findings/);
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
    await section(page, /^The Lady.s record/);
    await expect(page.locator("[data-lady-record] li")).toHaveCount(3);
  }

  expect((await t.now()).ladyLog).toHaveLength(3);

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
});

test("with the Lady off there is no tag, no record and no findings", async ({
  browser,
}) => {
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
});
