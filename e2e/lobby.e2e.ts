import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { SAVED_LOOK_KEY } from "../src/client/storage-keys";
import {
  BODY_LABELS,
  CLOAK_LABELS,
  EMBLEM_LABELS,
  HEADWEAR_LABELS,
  SKIN_LABELS,
} from "../src/client/avatar";
import { BODIES, CLOAKS, EMBLEMS, HEADWEAR, SKINS } from "../src/shared/avatar";
import { listNames } from "../src/shared/copy";
import {
  STAGE_TIMEOUT,
  closePlayers,
  createRoom,
  joinRoom,
  newPlayer,
  onStage,
  players,
  resize,
  sendRequest,
  watchViews,
  type SentView,
} from "./room-helpers";
import { lookOption, pickLook, showLookPart } from "./look-helpers";
import { LOOK_PARTS, type LookPart } from "../src/components/lobby/look-parts";

test.afterEach(closePlayers);

const tagOf = (page: Page, name: string): Locator =>
  page.locator("[data-tag]", { hasText: name });

async function cloakOf(tag: Locator): Promise<string> {
  const look = await tag.getAttribute("data-look");

  return look?.split("/")[2] ?? "";
}

function countLookRequests(page: Page) {
  const count = { sent: 0 };

  page.on("websocket", (socket) => {
    socket.on("framesent", (frame) => {
      if (
        typeof frame.payload === "string" &&
        frame.payload.includes('"lobby:avatar"')
      ) {
        count.sent += 1;
      }
    });
  });

  return count;
}

function visibleArea(target: Locator) {
  return target.evaluate((el) => {
    const own = el.getBoundingClientRect();
    let top = Math.max(own.top, 0);
    let bottom = Math.min(own.bottom, window.innerHeight);
    let left = Math.max(own.left, 0);
    let right = Math.min(own.right, window.innerWidth);

    for (let at = el.parentElement; at; at = at.parentElement) {
      const style = getComputedStyle(at);

      if (style.overflowX !== "visible" || style.overflowY !== "visible") {
        const clip = at.getBoundingClientRect();

        top = Math.max(top, clip.top);
        bottom = Math.min(bottom, clip.bottom);
        left = Math.max(left, clip.left);
        right = Math.min(right, clip.right);
      }
    }

    return { width: right - left, height: bottom - top };
  });
}

const picker = (page: Page) => page.getByRole("dialog", { name: "Your look" });

const openPicker = (page: Page) =>
  page.getByRole("button", { name: /^Your look/ }).click();

const otherCloak = (cloak: string) => CLOAKS.find((c) => c !== cloak) ?? "";

test("a picked look reaches the table once, on Done", async ({ browser }) => {
  const host = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");
  const guest = await newPlayer(browser);
  const sent = countLookRequests(guest.page);

  await joinRoom(guest.page, code, "Ansel");
  const hostsView = tagOf(host.page, "Ansel");

  await expect(hostsView).toHaveAttribute("data-look", /\//);
  const before = await cloakOf(hostsView);
  const chosen = otherCloak(before);

  await openPicker(guest.page);
  await expect(picker(guest.page)).toBeVisible();
  await expect(guest.page.locator("[data-stage-host]")).toHaveAttribute(
    "data-shot",
    "portrait",
  );
  await pickLook(picker(guest.page), `cloak:${chosen}`);
  await expect(hostsView).toHaveAttribute(
    "data-look",
    new RegExp(`/${before}/`),
  );
  await picker(guest.page).getByRole("button", { name: "Done" }).click();
  await expect(picker(guest.page)).toHaveCount(0);
  await expect(guest.page.locator("[data-stage-host]")).toHaveAttribute(
    "data-shot",
    "lobby",
  );
  await expect(hostsView).toHaveAttribute(
    "data-look",
    new RegExp(`/${chosen}/`),
  );
  expect(sent.sent).toBe(1);

  await openPicker(guest.page);
  await picker(guest.page).getByRole("button", { name: "Done" }).click();
  await expect(picker(guest.page)).toHaveCount(0);
  expect(sent.sent).toBe(1);

  const third = otherCloak(chosen);

  await openPicker(guest.page);
  await pickLook(picker(guest.page), `cloak:${third}`);
  await guest.page.keyboard.press("Escape");
  await expect(picker(guest.page)).toHaveCount(0);
  await expect(hostsView).toHaveAttribute(
    "data-look",
    new RegExp(`/${third}/`),
  );
  expect(sent.sent).toBe(2);
});

test("a look is kept on reload and carried to the next room", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");
  const guest = await newPlayer(browser);

  await joinRoom(guest.page, code, "Ansel");
  const before = await cloakOf(tagOf(host.page, "Ansel"));
  const chosen = otherCloak(before);

  await openPicker(guest.page);
  await pickLook(picker(guest.page), `cloak:${chosen}`);
  await guest.page
    .getByRole("button", { name: "Close your look" })
    .click({ position: { x: 10, y: 300 } });
  await expect(picker(guest.page)).toHaveCount(0);
  await expect(tagOf(host.page, "Ansel")).toHaveAttribute(
    "data-look",
    new RegExp(`/${chosen}/`),
  );

  await expect
    .poll(() =>
      guest.page.evaluate(
        (key) => window.localStorage.getItem(key),
        SAVED_LOOK_KEY,
      ),
    )
    .toContain(`"cloak":"${chosen}"`);

  await guest.page.reload();
  await expect(tagOf(guest.page, "Ansel")).toHaveAttribute(
    "data-look",
    new RegExp(`/${chosen}/`),
    STAGE_TIMEOUT,
  );

  const other = await newPlayer(browser);
  const next = await createRoom(other.page, "Mira");

  await joinRoom(guest.page, next, "Ansel");
  await expect(tagOf(other.page, "Ansel")).toHaveAttribute(
    "data-look",
    new RegExp(`/${chosen}/`),
  );
});

const startButton = (page: Page) =>
  page.getByRole("button", { name: "Start", exact: true });

const blockers = (page: Page) =>
  page.getByRole("status", { name: "Before the game starts" });

test(
  "five players ready up, the host starts, and each phone gets only its own game",
  { tag: "@smoke" },
  async ({ browser }) => {
    test.setTimeout(300_000);
    const host = await newPlayer(browser);
    const sent = new Map<Page, Array<SentView>>([
      [host.page, watchViews(host.page)],
    ]);
    const code = await createRoom(host.page, "Wren");
    const names = ["Ansel", "Bram", "Cora", "Dov"];
    const guests = [];

    for (const name of names) {
      const guest = await newPlayer(browser);

      sent.set(guest.page, watchViews(guest.page));
      await joinRoom(guest.page, code, name);
      guests.push(guest);
      await expect(players(guest.page)).toHaveCount(guests.length + 1);
    }

    await expect(startButton(host.page)).toBeDisabled();
    await expect(blockers(host.page)).toHaveText(
      "Waiting for Ansel, Bram, Cora and Dov to ready up.",
    );

    const waiting = [...names];

    for (const guest of guests) {
      const ready = guest.page.getByRole("button", { name: "I'm ready" });

      await ready.click();
      await expect(ready).toHaveAttribute("aria-pressed", "true");
      waiting.shift();

      if (waiting.length > 0) {
        await expect(blockers(host.page)).toHaveText(
          `Waiting for ${listNames(waiting)} to ready up.`,
        );
        await expect(startButton(host.page)).toBeDisabled();
      }
    }

    await expect(blockers(host.page)).toHaveText("Everyone is here and ready.");
    await expect(startButton(host.page)).toBeEnabled();

    const bram = guests[1];

    if (!bram) {
      throw new Error("No second guest");
    }

    const bramReady = bram.page.getByRole("button", { name: "I'm ready" });

    await bramReady.click();
    await expect(startButton(host.page)).toBeDisabled();
    await expect(blockers(host.page)).toHaveText(
      "Waiting for Bram to ready up.",
    );
    await bramReady.click();
    await expect(startButton(host.page)).toBeEnabled();

    const pages = [host.page, ...guests.map((g) => g.page)];

    await startButton(host.page).click();

    for (const page of pages) {
      await expect(
        page.getByRole("heading", { name: "Your role" }),
      ).toBeVisible();
    }

    for (const page of pages) {
      const confirmed = await sendRequest(page, code, "game:action", {
        type: "confirm_role",
      });

      expect(confirmed.result).toEqual({ ok: true, data: null });
    }

    const roles: Array<string> = [];

    for (const page of pages) {
      const views = sent.get(page) ?? [];
      const own = views[0]?.you.id;

      expect(own).toBeTruthy();
      await expect.poll(() => views.at(-1)?.phase?.name).toBe("team_building");
      expect(views.every((view) => view.you.id === own)).toBe(true);
      expect(views.at(-1)?.stage).toBe("game");
      roles.push(views.at(-1)?.you.role ?? "");
    }

    expect(roles.toSorted()).toEqual([
      "assassin",
      "merlin",
      "minion",
      "servant",
      "servant",
    ]);
  },
);

test("when the host leaves, the table is told who hosts now", async ({
  browser,
}) => {
  const wren = await newPlayer(browser);
  const code = await createRoom(wren.page, "Wren");
  const ansel = await newPlayer(browser);
  const bram = await newPlayer(browser);

  await joinRoom(ansel.page, code, "Ansel");
  await joinRoom(bram.page, code, "Bram");
  await expect(ansel.page.getByTestId("notice")).toHaveCount(0);

  await wren.page.getByRole("button", { name: "Leave room" }).click();
  await wren.page
    .getByRole("group", { name: "Leave the room?" })
    .getByRole("button", { name: "Leave" })
    .click();

  await expect(ansel.page.getByTestId("notice")).toHaveText(
    "You are now the host",
  );
  await expect(bram.page.getByTestId("notice")).toHaveText(
    "Ansel is now the host",
  );
  await expect(
    bram.page.getByTestId("player").filter({ hasText: "Ansel" }),
  ).toContainText("Host");
  await expect(bram.page.getByTestId("notice")).toHaveCount(0, {
    timeout: 10_000,
  });
  await ansel.page.reload();
  await expect(
    ansel.page.getByTestId("player").filter({ hasText: "Ansel (you)" }),
  ).toContainText("Host", STAGE_TIMEOUT);
  await expect(ansel.page.getByTestId("notice")).toHaveCount(0);
});

function labelled<T extends string>(
  items: ReadonlyArray<T>,
  labels: Record<T, string>,
): ReadonlyArray<readonly [T, string]> {
  return items.map((item) => [item, labels[item]] as const);
}

const LOOK_GROUPS: ReadonlyArray<{
  name: string;
  part: LookPart;
  options: ReadonlyArray<readonly [string, string]>;
}> = [
  { name: "Skin", part: "skin", options: labelled(SKINS, SKIN_LABELS) },
  {
    name: "Headwear",
    part: "headwear",
    options: labelled(HEADWEAR, HEADWEAR_LABELS),
  },
  { name: "Cloak", part: "cloak", options: labelled(CLOAKS, CLOAK_LABELS) },
  { name: "Emblem", part: "emblem", options: labelled(EMBLEMS, EMBLEM_LABELS) },
  { name: "Body", part: "body", options: labelled(BODIES, BODY_LABELS) },
];

function fitOf(page: Page) {
  return page.evaluate(() => {
    const options = [
      ...document.querySelectorAll<HTMLElement>("[data-picker] [data-look]"),
    ];

    const boxes = [
      ["page", document.documentElement],
      ["sheet", document.querySelector("[data-picker]")],
      ["body", document.querySelector(".sl-look-sheet__body")],
      ["panel", document.querySelector(".sl-look-panel")],
    ] as const;

    return {
      overflow: Object.fromEntries(
        boxes.map(([name, el]) => [
          name,
          el ? el.scrollWidth - el.clientWidth : 0,
        ]),
      ),
      small: options.flatMap((el) => {
        const box = el.getBoundingClientRect();

        return box.width < 44 || box.height < 44 ? [el.dataset.look] : [];
      }),
      clipped: options.flatMap((el) =>
        [...el.querySelectorAll<HTMLElement>("span")].some(
          (span) =>
            span.getBoundingClientRect().width > 1 &&
            (span.scrollWidth > span.clientWidth + 1 ||
              span.scrollHeight > span.clientHeight + 1),
        )
          ? [el.dataset.look]
          : [],
      ),
    };
  });
}

async function expectEveryOption(page: Page) {
  const sheet = picker(page);
  const heights = new Set<number>();

  for (const { name, part, options } of LOOK_GROUPS) {
    await showLookPart(sheet, part);
    const group = sheet.getByRole("group", { name, exact: true });

    await expect(group.getByRole("button")).toHaveCount(options.length);

    for (const [item, label] of options) {
      const option = group.locator(`[data-look="${part}:${item}"]`);

      await expect(option).toHaveText(label);
      await expect(option).toHaveAccessibleName(label);
    }

    expect(await fitOf(page), `${name} fits`).toEqual({
      overflow: { page: 0, sheet: 0, body: 0, panel: 0 },
      small: [],
      clipped: [],
    });
    heights.add(Math.round((await sheet.boundingBox())?.height ?? 0));
  }

  expect(heights.size, "the sheet keeps its size between parts").toBe(1);
}

test("host and guest see every look option at 320, 390 and 1440px", async ({
  browser,
}) => {
  const viewports = [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ];
  const host = await newPlayer(browser, { viewport: viewports[0] });
  const code = await createRoom(host.page, "Wren");
  const guest = await newPlayer(browser, { viewport: viewports[0] });

  await joinRoom(guest.page, code, "Ansel");

  for (const viewport of viewports) {
    for (const { page } of [host, guest]) {
      await resize(page, viewport);

      if (viewport.width >= 1024) {
        await page.reload();
        await onStage(page, "lobby");
      }

      await openPicker(page);
      await expect(picker(page)).toBeVisible();
      await expectEveryOption(page);
      const done = picker(page).getByRole("button", { name: "Done" });
      const undo = picker(page).getByRole("button", { name: "Undo" });

      await expect(done).toBeInViewport({ ratio: 1 });
      await expect(undo).toBeInViewport({ ratio: 1 });

      if (viewport.width >= 1024) {
        const unseen = await page.evaluate(() => {
          const body = document.querySelector(".sl-look-sheet__body");

          return body ? body.scrollHeight - body.clientHeight : -1;
        });

        expect(
          unseen,
          `the whole wardrobe fits without scrolling at ${viewport.width}px`,
        ).toBe(0);
      }

      const portrait = await page
        .locator('[data-stage-slot="lobby"]')
        .boundingBox();
      const sheet = await picker(page).boundingBox();

      expect(portrait?.height ?? 0).toBeGreaterThan(viewport.height / 4);

      if (viewport.width < 1024) {
        expect(
          (portrait?.y ?? 0) + (portrait?.height ?? 0),
        ).toBeLessThanOrEqual((sheet?.y ?? 0) + 1);
      } else {
        expect((portrait?.x ?? 0) + (portrait?.width ?? 0)).toBeLessThanOrEqual(
          (sheet?.x ?? 0) + 1,
        );
      }

      await done.click();
      await expect(picker(page)).toHaveCount(0);
    }
  }
});

test("on a phone the look sheet shows one part at a time, scrolls to Wizard and undoes one change per press", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    viewport: { width: 390, height: 844 },
  });

  await createRoom(page, "Wren");
  const sheet = picker(page);
  const shot = page.locator("[data-stage-host]");
  const tag = tagOf(page, "Wren");
  const tab = (name: string) => sheet.getByRole("tab", { name, exact: true });

  await expect(tag).toHaveAttribute("data-look", /\//);
  const [body, skin, cloak, headwear, emblem] = (
    (await tag.getAttribute("data-look")) ?? ""
  ).split("/");
  const lookIs = (parts: ReadonlyArray<string | undefined>) =>
    expect(tag).toHaveAttribute("data-look", parts.join("/"));

  await openPicker(page);
  await expect(sheet.getByRole("tab")).toHaveText([
    "Skin",
    "Headwear",
    "Cloak",
    "Emblem",
    "Body",
  ]);
  await expect(tab("Skin")).toHaveAttribute("aria-selected", "true");
  await expect(sheet.getByRole("tabpanel")).toHaveAccessibleName("Skin");
  await expect(shot).toHaveAttribute("data-shot", "portrait");
  const height = (await sheet.boundingBox())?.height;

  await tab("Skin").focus();
  await page.keyboard.press("ArrowRight");
  await expect(tab("Headwear")).toBeFocused();
  await expect(tab("Headwear")).toHaveAttribute("aria-selected", "true");
  const track = sheet.locator(
    '[data-scroller="headwear"] .sl-look-scroll__track',
  );

  expect(
    await track.evaluate((el) => el.scrollWidth > el.clientWidth),
    "the headwear row is wider than the phone, so it scrolls",
  ).toBe(true);
  await page.keyboard.press("Tab");
  await expect(
    sheet.locator(`[data-look="headwear:${HEADWEAR[0]}"]`),
  ).toBeFocused();
  await page.keyboard.press("End");
  const wizard = sheet.locator('[data-look="headwear:wizard"]');

  await expect(wizard).toBeFocused();
  await expect(wizard).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Enter");
  await expect(wizard).toHaveAttribute("aria-pressed", "true");
  await lookIs([body, skin, cloak, "wizard", emblem]);

  const newCloak = otherCloak(cloak ?? "");
  const newSkin = SKINS.find((s) => s !== skin) ?? "";

  await pickLook(sheet, `cloak:${newCloak}`);
  await pickLook(sheet, `skin:${newSkin}`);
  await lookIs([body, newSkin, newCloak, "wizard", emblem]);
  expect((await sheet.boundingBox())?.height).toBe(height);
  await expect(shot).toHaveAttribute("data-shot", "portrait");
  expect(
    await page.evaluate(() => ({
      x: window.scrollX,
      wide:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    })),
  ).toEqual({ x: 0, wide: 0 });

  const undo = sheet.getByRole("button", { name: "Undo" });

  await undo.click();
  await lookIs([body, skin, newCloak, "wizard", emblem]);
  await expect(tab("Skin")).toHaveAttribute("aria-selected", "true");
  await undo.click();
  await lookIs([body, skin, cloak, "wizard", emblem]);
  await expect(tab("Cloak")).toHaveAttribute("aria-selected", "true");
  await undo.click();
  await lookIs([body, skin, cloak, headwear, emblem]);
  await expect(tab("Headwear")).toHaveAttribute("aria-selected", "true");
  await expect(
    sheet.locator(`[data-look="headwear:${headwear}"]`),
  ).toBeInViewport({ ratio: 1 });
  await expect(undo).toHaveAttribute("aria-disabled", "true");
  await expect(undo).toBeFocused();
  await page.keyboard.press("Enter");
  await lookIs([body, skin, cloak, headwear, emblem]);

  await pickLook(sheet, "headwear:wizard");
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(shot).toHaveAttribute("data-shot", "lobby");
  await lookIs([body, skin, cloak, "wizard", emblem]);

  await openPicker(page);
  await expect(tab("Skin")).toHaveAttribute("aria-selected", "true");
  await expect(undo).toHaveAttribute("aria-disabled", "true");
  await showLookPart(sheet, "headwear");
  await expect(wizard).toHaveAttribute("aria-pressed", "true");
  await expect(wizard).toBeInViewport({ ratio: 1 });
});

test("on a wide screen the headwear row scrolls with its arrows and keeps Wizard in view", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    viewport: { width: 1440, height: 900 },
  });

  await createRoom(page, "Wren");
  await openPicker(page);
  const sheet = picker(page);
  const row = sheet.locator('[data-scroller="headwear"]');
  const track = row.locator(".sl-look-scroll__track");
  const left = () => track.evaluate((el) => el.scrollLeft);
  const wizard = sheet.locator('[data-look="headwear:wizard"]');

  await track.evaluate((el) => el.scrollTo({ left: 0, behavior: "instant" }));
  await expect(row).toHaveAttribute("data-more-end", "");
  await expect(row).not.toHaveAttribute("data-more-start", "");
  await row.locator(".sl-look-scroll__nudge--end").click();
  await expect.poll(left).toBeGreaterThan(0);
  await expect(
    row.locator(".sl-look-scroll__nudge--end"),
    "a scroll arrow never takes focus, so Tab cannot leave the dialog from it",
  ).not.toBeFocused();
  await expect(row).toHaveAttribute("data-more-start", "");
  await wizard.click();
  await expect(wizard).toHaveAttribute("aria-pressed", "true");
  await expect(wizard).toBeInViewport({ ratio: 1 });
  await row.locator(".sl-look-scroll__nudge--start").click();
  await expect.poll(left).toBe(0);
  await expect(wizard).not.toBeInViewport({ ratio: 1 });
  await sheet.locator('[data-look="headwear:helm"]').click();
  await expect(wizard).toHaveAttribute("aria-pressed", "false");
  await sheet.getByRole("button", { name: "Undo" }).click();
  await expect(wizard).toHaveAttribute("aria-pressed", "true");
  await expect(wizard).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollX)).toBe(0);
});

test("at 410x280, 320x568 and 390x844 every headwear scroll arrow press leaves keyboard focus on a tile in view", async ({
  browser,
}) => {
  const viewports = [
    { width: 410, height: 280 },
    { width: 320, height: 568 },
    { width: 390, height: 844 },
  ];
  const { page } = await newPlayer(browser, {
    reducedMotion: "reduce",
    viewport: viewports[0],
  });

  await createRoom(page, "Wren");
  const sheet = picker(page);

  for (const viewport of viewports) {
    await resize(page, viewport);
    await openPicker(page);
    await showLookPart(sheet, "headwear");
    const row = sheet.locator('[data-scroller="headwear"]');
    const track = row.locator(".sl-look-scroll__track");
    const room = await track.evaluate((el) => el.scrollWidth - el.clientWidth);
    const focused = sheet.locator('[data-look^="headwear:"]:focus');
    const ends = {
      end: sheet.locator(`[data-look="headwear:${HEADWEAR[0]}"]`),
      start: sheet.locator(`[data-look="headwear:${HEADWEAR.at(-1)}"]`),
    };

    expect(
      room,
      `the headwear row overflows at ${viewport.width}x${viewport.height}`,
    ).toBeGreaterThan(0);

    for (let from = 0; from <= room; from += 6) {
      for (const side of ["end", "start"] as const) {
        if (side === "end" ? from >= room - 1 : from <= 1) {
          continue;
        }

        await ends[side].focus();
        await track.evaluate(
          (el, x) => el.scrollTo({ left: x, behavior: "instant" }),
          from,
        );
        await expect(row).toHaveAttribute(`data-more-${side}`, "");
        await row.locator(`.sl-look-scroll__nudge--${side}`).click();
        await expect(
          focused,
          `the ${side} arrow from ${from}px at ${viewport.width}x${viewport.height} leaves focus in view`,
        ).toBeInViewport({ ratio: 0.5 });
      }
    }

    await sheet.getByRole("button", { name: "Done" }).click();
    await expect(sheet).toHaveCount(0);
  }
});

test("a scroll arrow moves keyboard focus to a tile it leaves in view", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    viewport: { width: 390, height: 844 },
  });

  await createRoom(page, "Wren");
  await openPicker(page);
  const sheet = picker(page);

  await showLookPart(sheet, "headwear");
  const row = sheet.locator('[data-scroller="headwear"]');
  const last = sheet.locator(`[data-look="headwear:${HEADWEAR.at(-1)}"]`);
  const focused = sheet.locator('[data-look^="headwear:"]:focus');

  await sheet.locator(`[data-look="headwear:${HEADWEAR[0]}"]`).focus();
  await page.keyboard.press("End");
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 1 });
  await row.locator(".sl-look-scroll__nudge--start").click();
  await expect(last).not.toBeInViewport({ ratio: 1 });
  await expect(focused).toHaveCount(1);
  await expect(focused).toBeInViewport({ ratio: 1 });
  await expect(last).not.toBeFocused();
});

test("a scroll arrow keeps focus on a tile it brings fully into view", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    viewport: { width: 390, height: 844 },
  });

  await createRoom(page, "Wren");
  await openPicker(page);
  const sheet = picker(page);

  await showLookPart(sheet, "headwear");
  const row = sheet.locator('[data-scroller="headwear"]');
  const track = row.locator(".sl-look-scroll__track");
  const first = sheet.locator(`[data-look="headwear:${HEADWEAR[0]}"]`);

  await first.focus();
  await track.evaluate((el) => el.scrollTo({ left: 8, behavior: "instant" }));
  await expect(row).toHaveAttribute("data-more-start", "");
  await row.locator(".sl-look-scroll__nudge--start").click();
  await expect.poll(() => track.evaluate((el) => el.scrollLeft)).toBe(0);
  await expect(first).toBeFocused();
  await expect(first).toBeInViewport({ ratio: 1 });
});

test("on short landscape screens the look sheet docks beside the character and every option stays tappable", async ({
  browser,
}) => {
  const viewports = [
    { width: 390, height: 260 },
    { width: 480, height: 300 },
    { width: 563, height: 260 },
    { width: 667, height: 256 },
    { width: 844, height: 390 },
  ];
  const { page } = await newPlayer(browser, { viewport: viewports[0] });

  await createRoom(page, "Wren");
  const sheet = picker(page);

  for (const viewport of viewports) {
    await resize(page, viewport);
    await openPicker(page);
    const done = sheet.getByRole("button", { name: "Done" });

    await expect(done).toBeInViewport({ ratio: 1 });
    await done.click({ trial: true, timeout: 5000 });
    const box = await sheet.boundingBox();
    const portrait = await page
      .locator('[data-stage-slot="lobby"]')
      .boundingBox();

    expect(box?.height ?? 0).toBeGreaterThan(viewport.height * 0.75);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeGreaterThanOrEqual(
      viewport.height - 1,
    );
    expect((portrait?.x ?? 0) + (portrait?.width ?? 0)).toBeLessThanOrEqual(
      (box?.x ?? 0) + 1,
    );
    expect(portrait?.height ?? 0).toBeGreaterThan(viewport.height / 2);
    const sound = await page.locator(".sl-soundtoggle").boundingBox();

    expect(
      (sound?.y ?? 0) + (sound?.height ?? 0),
      "the sound switch sits above the sheet, not over it",
    ).toBeLessThanOrEqual((box?.y ?? 0) + 1);

    for (const tab of await sheet.getByRole("tab").all()) {
      const shown = await visibleArea(tab);
      const name = await tab.textContent();

      expect(
        shown.width,
        `the ${name} tab is wide enough to tap`,
      ).toBeGreaterThanOrEqual(43.5);
      expect(
        shown.height,
        `the ${name} tab is tall enough to tap`,
      ).toBeGreaterThanOrEqual(43.5);
    }

    for (const part of LOOK_PARTS) {
      await showLookPart(sheet, part);
      const options = sheet.locator(`[data-look^="${part}:"]`);

      for (const option of await options.all()) {
        await option.scrollIntoViewIfNeeded();
        const shown = await visibleArea(option);
        const name = await option.getAttribute("data-look");

        expect(
          shown.width,
          `${name} is wide enough to tap`,
        ).toBeGreaterThanOrEqual(43.5);
        expect(
          shown.height,
          `${name} is tall enough to tap`,
        ).toBeGreaterThanOrEqual(43.5);
      }
    }

    await done.click();
    await expect(sheet).toHaveCount(0);
  }
});

test("the look picker works from the keyboard and hands focus back", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const { page } = host;

  await createRoom(page, "Wren");
  const opener = page.getByRole("button", { name: /^Your look/ });
  const undo = picker(page).getByRole("button", { name: "Undo" });
  const last = picker(page).locator(`[data-look="body:${BODIES.at(-1)}"]`);

  await opener.focus();
  await page.keyboard.press("Enter");
  await expect(picker(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(undo).toBeFocused();
  await expect(undo).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Shift+Tab");
  await expect(last).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(undo).toBeFocused();

  const white = await lookOption(picker(page), "cloak:white");

  await white.focus();
  await page.keyboard.press("Space");
  await expect(white).toHaveAttribute("aria-pressed", "true");
  const wizard = await lookOption(picker(page), "headwear:wizard");

  await wizard.focus();
  await expect(wizard).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Enter");
  await expect(wizard).toHaveAttribute("aria-pressed", "true");
  await expect(undo).toHaveAttribute("aria-disabled", "false");
  await page.keyboard.press("Escape");
  await expect(picker(page)).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(tagOf(page, "Wren")).toHaveAttribute(
    "data-look",
    /\/white\/wizard\//,
  );

  await opener.click();
  await page
    .getByRole("button", { name: "Close your look" })
    .click({ position: { x: 10, y: 300 } });
  await expect(picker(page)).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("sound controls work with the keyboard while the look picker keeps focus", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    viewport: { width: 1440, height: 900 },
  });

  await createRoom(page, "Wren");
  const opener = page.getByRole("button", { name: /^Your look/ });
  const sound = page.getByRole("button", { name: "Sound", exact: true });
  const soundSwitch = page.getByRole("switch", { name: "Sound" });
  const volume = page.getByRole("slider", { name: "Volume" });
  const first = picker(page).getByRole("button", { name: "Undo" });
  const last = picker(page).locator(`[data-look="body:${BODIES.at(-1)}"]`);

  await opener.click();
  await expect(picker(page)).toBeFocused();
  await sound.click();
  await expect(sound).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(soundSwitch).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(volume).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(volume).toHaveValue("95");
  await expect(soundSwitch).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(sound).toBeFocused();
  await expect(sound).toHaveAttribute("aria-expanded", "false");
  await expect(picker(page)).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(first).toBeFocused();
  await expect(sound).toHaveAttribute("aria-expanded", "false");
  await sound.click();
  await page.keyboard.press("Shift+Tab");
  await expect(last).toBeFocused();
  await sound.focus();
  await page.keyboard.press("Escape");
  await expect(picker(page)).toHaveCount(0);
  await expect(opener).toBeFocused();
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 667, height: 256 },
]) {
  test(`at ${viewport.width}x${viewport.height} the sound panel leaves Done free and Escape closes it before the look picker`, async ({
    browser,
  }) => {
    const { page } = await newPlayer(browser, { viewport });

    await createRoom(page, "Wren");
    const sound = page.getByRole("button", { name: "Sound", exact: true });
    const panel = page.getByRole("group", { name: "Sound settings" });
    const done = picker(page).getByRole("button", { name: "Done" });

    await openPicker(page);
    await expect(picker(page)).toBeFocused();
    await sound.click();
    await expect(sound).toHaveAttribute("aria-expanded", "true");
    await expect(panel).toHaveCSS("transform", "none");
    expect(
      await done.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const hit = document.elementFromPoint(
          box.x + box.width / 2,
          box.y + box.height / 2,
        );

        return hit !== null && el.contains(hit);
      }),
      "Done is on top at its centre with the sound panel open",
    ).toBe(true);
    await done.click({ trial: true, timeout: 5000 });

    for (const control of [
      panel.getByText("Volume", { exact: true }),
      panel.getByRole("switch", { name: "Sound" }),
      panel.getByRole("slider", { name: "Volume" }),
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 });
    }

    await page.locator(".sl-sound__head").click();
    await expect(sound).not.toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sound).toHaveAttribute("aria-expanded", "false");
    await expect(sound).toBeFocused();
    await expect(picker(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(picker(page)).toHaveCount(0);
  });
}

test("the room panel is back at once when the look picker closes after the flight in", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    reducedMotion: "no-preference",
  });

  await createRoom(page, "Wren");
  const panel = page.getByRole("region", { name: "Room", exact: true });
  const opener = page.getByRole("button", { name: /^Your look/ });
  const shown = () =>
    panel.evaluate((el) => ({
      opacity: getComputedStyle(el).opacity,
      running: el.getAnimations().length,
    }));

  await expect.poll(shown, STAGE_TIMEOUT).toEqual({ opacity: "1", running: 0 });
  await opener.click();
  await picker(page).getByRole("button", { name: "Done" }).click();
  await expect(picker(page)).toHaveCount(0);
  expect(await shown()).toEqual({ opacity: "1", running: 0 });
  await expect(opener).toBeFocused();
});

test("white and wizard reach the other player once, on Done, and stay after reload", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");
  const guest = await newPlayer(browser);
  const sent = countLookRequests(guest.page);

  await joinRoom(guest.page, code, "Ansel");
  const hostsView = tagOf(host.page, "Ansel");

  await expect(hostsView).toHaveAttribute("data-look", /\//);
  await openPicker(guest.page);

  for (const look of ["cloak:white", "headwear:wizard"]) {
    await pickLook(picker(guest.page), look);
  }

  await expect(tagOf(guest.page, "Ansel")).toHaveAttribute(
    "data-look",
    /\/white\/wizard\//,
  );
  await expect(hostsView).not.toHaveAttribute("data-look", /\/white\/wizard\//);
  expect(sent.sent).toBe(0);
  await picker(guest.page).getByRole("button", { name: "Done" }).click();
  await expect(hostsView).toHaveAttribute("data-look", /\/white\/wizard\//);
  expect(sent.sent).toBe(1);
  await expect
    .poll(() =>
      guest.page.evaluate(
        (key) => window.localStorage.getItem(key),
        SAVED_LOOK_KEY,
      ),
    )
    .toMatch(/"cloak":"white".*"headwear":"wizard"/);

  await guest.page.reload();
  await expect(tagOf(guest.page, "Ansel")).toHaveAttribute(
    "data-look",
    /\/white\/wizard\//,
    STAGE_TIMEOUT,
  );
  await expect(hostsView).toHaveAttribute("data-look", /\/white\/wizard\//);
});

test("a refused look is not shown to others or saved on the device", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");
  const guest = await newPlayer(browser);

  await guest.context.routeWebSocket(/\/api\/socket\//, (page) => {
    const server = page.connectToServer();

    page.onMessage((message) => {
      const text = String(message);
      const id = /"id":(\d+)/.exec(text)?.[1];

      if (text.includes('"event":"lobby:avatar"') && id) {
        page.send(
          JSON.stringify({
            type: "ack",
            id: Number(id),
            result: {
              ok: false,
              error: { code: "INVALID_PAYLOAD", message: "Refused in test" },
            },
          }),
        );

        return;
      }

      server.send(message);
    });
    server.onMessage((message) => page.send(message));
  });

  await joinRoom(guest.page, code, "Ansel");
  const hostsView = tagOf(host.page, "Ansel");

  await expect(hostsView).toHaveAttribute("data-look", /\//);
  const before = await hostsView.getAttribute("data-look");

  await openPicker(guest.page);
  await pickLook(picker(guest.page), "cloak:white");
  await picker(guest.page).getByRole("button", { name: "Done" }).click();
  await expect(tagOf(guest.page, "Ansel")).toHaveAttribute(
    "data-look",
    before ?? "",
  );
  await expect(hostsView).toHaveAttribute("data-look", before ?? "");
  const stored = await guest.page.evaluate(
    (key) => window.localStorage.getItem(key),
    SAVED_LOOK_KEY,
  );

  expect(stored ?? "").not.toContain('"cloak":"white"');
});

async function holdRepliesAfterLook(context: BrowserContext) {
  const held = { on: false, release: () => {} };

  await context.routeWebSocket(/\/api\/socket\//, (page) => {
    const server = page.connectToServer();
    const queue: Array<string | Buffer> = [];

    page.onMessage((message) => {
      if (String(message).includes('"event":"lobby:avatar"')) {
        held.on = true;
      }

      server.send(message);
    });
    server.onMessage((message) => {
      if (held.on) {
        queue.push(message);

        return;
      }

      page.send(message);
    });

    held.release = () => {
      held.on = false;

      for (const message of queue.splice(0)) {
        page.send(message);
      }
    };
  });

  return held;
}

test("reopening the look picker while a save is on its way starts from the look being saved", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");
  const guest = await newPlayer(browser);
  const sent = countLookRequests(guest.page);
  const held = await holdRepliesAfterLook(guest.context);

  await joinRoom(guest.page, code, "Ansel");
  const hostsView = tagOf(host.page, "Ansel");
  const dialog = picker(guest.page);

  await expect(hostsView).toHaveAttribute("data-look", /\//);
  await openPicker(guest.page);
  await pickLook(dialog, "headwear:wizard");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(hostsView).toHaveAttribute("data-look", /\/wizard\//);
  expect(sent.sent).toBe(1);

  await openPicker(guest.page);
  const wizard = await lookOption(dialog, "headwear:wizard");

  await expect(wizard).toHaveAttribute("aria-pressed", "true");
  held.release();
  await expect
    .poll(() =>
      guest.page.evaluate(
        (key) => window.localStorage.getItem(key),
        SAVED_LOOK_KEY,
      ),
    )
    .toMatch(/"headwear":"wizard"/);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);
  expect(sent.sent, "Done without edits sends nothing").toBe(1);
  await expect(hostsView).toHaveAttribute("data-look", /\/wizard\//);
});

test("a look chosen while an earlier one is still saving is sent and kept", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");
  const guest = await newPlayer(browser);
  const sent = countLookRequests(guest.page);
  const held = await holdRepliesAfterLook(guest.context);

  await joinRoom(guest.page, code, "Ansel");
  const hostsView = tagOf(host.page, "Ansel");
  const dialog = picker(guest.page);

  await expect(hostsView).toHaveAttribute("data-look", /\//);
  const first = (await hostsView.getAttribute("data-look")) ?? "";
  const headwear = first.split("/")[3];

  expect(headwear).not.toBe("wizard");
  await openPicker(guest.page);
  await pickLook(dialog, "headwear:wizard");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(hostsView).toHaveAttribute("data-look", /\/wizard\//);

  await openPicker(guest.page);
  await pickLook(dialog, `headwear:${headwear}`);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);
  expect(sent.sent, "going back to the first look is a change").toBe(2);
  await expect(tagOf(guest.page, "Ansel")).toHaveAttribute("data-look", first);
  await expect(hostsView).toHaveAttribute("data-look", first);

  held.release();
  await expect
    .poll(() =>
      guest.page.evaluate(
        (key) => window.localStorage.getItem(key),
        SAVED_LOOK_KEY,
      ),
    )
    .toMatch(new RegExp(`"headwear":"${headwear}"`));
  await expect(tagOf(guest.page, "Ansel")).toHaveAttribute("data-look", first);
  await expect(hostsView).toHaveAttribute("data-look", first);
});
