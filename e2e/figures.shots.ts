import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { Avatar } from "../src/shared/avatar";
import {
  closePlayers,
  createRoom,
  newPlayer,
  onStage,
  players,
  seatOnPlainPage,
  sendRequest,
  STAGE_TIMEOUT,
} from "./room-helpers";

test.afterEach(closePlayers);

const OUT = path.join(
  import.meta.dirname,
  "..",
  "docs",
  "design",
  "screenshots",
  "figures",
);

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;

const GUESTS: ReadonlyArray<{ name: string; avatar: Avatar }> = [
  {
    name: "Ansel",
    avatar: {
      body: "male",
      skin: "ebony",
      cloak: "white",
      headwear: "wizard",
      emblem: "moon",
    },
  },
  {
    name: "Bram",
    avatar: {
      body: "female",
      skin: "porcelain",
      cloak: "rose",
      headwear: "cap",
      emblem: "sun",
    },
  },
  {
    name: "Cora",
    avatar: {
      body: "male",
      skin: "frost",
      cloak: "slate",
      headwear: "helm",
      emblem: "key",
    },
  },
  {
    name: "Dov",
    avatar: {
      body: "female",
      skin: "umber",
      cloak: "moss",
      headwear: "circlet",
      emblem: "leaf",
    },
  },
  {
    name: "Elsie",
    avatar: {
      body: "female",
      skin: "moss",
      cloak: "amber",
      headwear: "bare",
      emblem: "star",
    },
  },
  {
    name: "Finch",
    avatar: {
      body: "male",
      skin: "peach",
      cloak: "plum",
      headwear: "hood",
      emblem: "sun",
    },
  },
  {
    name: "Greer",
    avatar: {
      body: "female",
      skin: "gilded",
      cloak: "white",
      headwear: "wizard",
      emblem: "key",
    },
  },
  {
    name: "Hale",
    avatar: {
      body: "male",
      skin: "bronze",
      cloak: "river",
      headwear: "bare",
      emblem: "moon",
    },
  },
  {
    name: "Ivo",
    avatar: {
      body: "female",
      skin: "starborn",
      cloak: "canvas",
      headwear: "hood",
      emblem: "leaf",
    },
  },
];

async function capture(page: Page, name: string, width: number) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({
    path: path.join(OUT, `${name}-${width}.jpg`),
    type: "jpeg",
    quality: 82,
    timeout: 60_000,
  });
}

async function seatGuests(
  browser: Parameters<typeof newPlayer>[0],
  code: string,
  guests: ReadonlyArray<{ name: string; avatar: Avatar }> = GUESTS,
) {
  for (const guest of guests) {
    const { context } = await newPlayer(browser);
    const seat = await seatOnPlainPage(context, code, "room:join", guest.name);
    const sent = await sendRequest(seat.page, code, "lobby:avatar", {
      avatar: guest.avatar,
    });

    expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
  }
}

for (const viewport of VIEWPORTS) {
  test.describe(`figures ${viewport.width}`, { tag: "@200-figures" }, () => {
    test.use({
      viewport,
      deviceScaleFactor: viewport.width < 600 ? 2 : 1,
    });

    test("ten seats and your look", async ({ page, browser }) => {
      test.setTimeout(420_000);
      const code = await createRoom(page, "Wren");
      const look = page.getByRole("dialog", { name: "Your look" });
      const stage = page.locator("[data-stage-host]");

      await capture(page, "01-lobby-alone", viewport.width);
      await seatGuests(browser, code);
      await expect(players(page)).toHaveCount(GUESTS.length + 1);
      await capture(page, "02-lobby-ten-seats", viewport.width);

      await page.getByRole("button", { name: /^Your look/ }).click();
      await expect(stage).toHaveAttribute("data-shot", "portrait");
      await capture(page, "03-look-portrait-before", viewport.width);
      await look.getByRole("button", { name: "Wizard hat" }).click();
      await look.getByRole("button", { name: "White", exact: true }).click();
      await capture(page, "04-look-portrait-wizard-white", viewport.width);
      await look.getByRole("button", { name: "Male", exact: true }).click();
      await look.getByRole("button", { name: "Feathered cap" }).click();
      await capture(page, "05-look-portrait-male-cap", viewport.width);
      await look.getByRole("button", { name: "Done" }).click();
      await expect(look).toBeHidden();
      await onStage(page, "lobby");
      await capture(page, "06-lobby-ten-seats-changed", viewport.width);
    });

    test("arrival and idle motion", async ({ page, browser }) => {
      test.setTimeout(300_000);
      const code = await createRoom(page, "Wren");

      await seatGuests(browser, code, GUESTS.slice(0, 3));
      await expect(players(page)).toHaveCount(4, STAGE_TIMEOUT);
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.waitForTimeout(3000);
      await seatGuests(browser, code, GUESTS.slice(3, 6));
      await expect(players(page)).toHaveCount(7, STAGE_TIMEOUT);
      await page.waitForTimeout(6000);
      await page.getByRole("button", { name: /^Your look/ }).click();
      await page.waitForTimeout(4000);
      await page
        .getByRole("dialog", { name: "Your look" })
        .getByRole("button", { name: "Wizard hat" })
        .click();
      await page.waitForTimeout(5000);
    });
  });
}
