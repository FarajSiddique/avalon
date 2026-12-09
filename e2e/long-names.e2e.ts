import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  closePlayers,
  confirmAll,
  onStage,
  openGamePage,
  sendRequest,
  STAGE_TIMEOUT,
  startHeldGame,
} from "./room-helpers";

test.afterEach(closePlayers);

const NAMES = "ABCDEFGHIJ"
  .split("")
  .map((letter) => `${"W".repeat(15)}${letter}`);

const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

const ROLES = [
  { role: "merlin", shown: 4 },
  { role: "assassin", shown: 3 },
  { role: "percival", shown: 2 },
] as const;

async function settledCentre(
  target: Locator,
): Promise<{ x: number; y: number }> {
  let last = "";

  await expect
    .poll(async () => {
      const box = await target.boundingBox();
      const now = box ? JSON.stringify(box) : "none";
      const settled = box !== null && now === last;

      last = now;

      return settled;
    })
    .toBe(true);
  const box = await target.boundingBox();

  if (!box) {
    throw new Error("Nothing to press");
  }

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function pressOn(page: Page, target: Locator): Promise<void> {
  await target.hover();
  const { x, y } = await settledCentre(target);

  await page.mouse.move(x, y);
  await page.mouse.down();
}

async function expectInside(page: Page, card: Locator): Promise<void> {
  await expect
    .poll(async () => {
      const box = await card.boundingBox();
      const viewport = page.viewportSize();

      if (!box || !viewport) {
        return "no box";
      }

      const inside =
        box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= viewport.width + 0.5 &&
        box.y + box.height <= viewport.height + 0.5;

      return inside
        ? "inside"
        : `${JSON.stringify(box)} in ${viewport.width}x${viewport.height}`;
    })
    .toBe("inside");
}

async function expectBelowHeader(page: Page, card: Locator): Promise<void> {
  await expect
    .poll(async () => {
      const header = await page.locator("main > header p").last().boundingBox();
      const box = await card.boundingBox();

      if (!header || !box) {
        return "no box";
      }

      const clear =
        box.y >= header.y + header.height - 0.5 ||
        box.x >= header.x + header.width - 0.5;

      return clear
        ? "clear"
        : `card ${JSON.stringify(box)} over header ${JSON.stringify(header)}`;
    })
    .toBe("clear");
}

async function expectFullNames(card: Locator, count: number): Promise<void> {
  const lines = card.locator("[data-known-name]");

  await expect(lines).toHaveCount(count);
  const read = await lines.evaluateAll((els) =>
    els.map((el) => {
      const text = [...el.childNodes]
        .flatMap((node) =>
          node.nodeType === Node.TEXT_NODE ? [node.textContent ?? ""] : [],
        )
        .join("");
      const inner = (selector: string) =>
        [...el.querySelectorAll(selector)]
          .map((node) => node.textContent ?? "")
          .join("");

      return {
        title: el.getAttribute("title") ?? "",
        heard: text + inner(":scope > :not([aria-hidden])"),
        seen: text + inner(":scope > :not(.sr-only)"),
        fits:
          el.scrollWidth <= el.clientWidth + 1 ||
          getComputedStyle(el).textOverflow === "ellipsis",
      };
    }),
  );
  const titles = read.map((line) => line.title);

  expect(new Set(titles).size).toBe(count);
  expect(new Set(read.map((line) => line.seen)).size).toBe(count);

  for (const line of read) {
    expect(NAMES).toContain(line.title);
    expect(line.heard.startsWith(line.title)).toBe(true);
    expect(line.fits).toBe(true);
  }
}

test("sixteen-letter names keep the role card and the role peek inside the window", async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const table = await startHeldGame(
    browser,
    NAMES,
    { reducedMotion: "reduce", viewport: SIZES[0] },
    async (host) => {
      const code = new URL(host.url()).pathname.split("/").at(-1) ?? "";
      const sent = await sendRequest(host, code, "lobby:settings", {
        optionalRoles: ["percival", "morgana"],
        ladyOfTheLake: false,
      });

      expect(sent.result?.ok).toBe(true);
    },
  );
  const { code, players } = table;

  await table.hostPage.close();
  const pages = new Map<Page, number>();

  for (const { role, shown } of ROLES) {
    const player = players.find((p) => p.views.at(-1)?.you.role === role);

    if (!player) {
      throw new Error(`Nobody is ${role}`);
    }

    const page = await openGamePage(player, code);

    pages.set(page, shown);
    const card = page.locator("main button.sl-skycard");

    for (const size of SIZES) {
      await page.setViewportSize(size);
      await pressOn(page, card);
      await expect(page.getByText(/^You are /)).toBeVisible();
      await expectInside(page, card);
      await expectBelowHeader(page, card);
      await expectFullNames(card, shown);
      await page.mouse.up();
    }
  }

  await confirmAll(table.asTable());

  for (const [page, shown] of pages) {
    await onStage(page, "table");

    for (const size of SIZES) {
      await page.setViewportSize(size);
      await pressOn(page, page.locator("main button[data-role-peek]"));
      const peek = page.locator("[data-role-peek-card] > div");

      await expect(peek).toBeVisible(STAGE_TIMEOUT);
      await expectInside(page, peek);
      await expectFullNames(peek, shown);
      await page.mouse.up();
    }
  }
});
