import { expect, test, type Page } from "@playwright/test";
import { NAME_SETS, walkLongTable } from "./long-table";
import { closePlayers } from "./room-helpers";

test.afterEach(closePlayers);

const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

async function spills(page: Page): Promise<Array<string>> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const found: Array<string> = [];

    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      const own = [...el.childNodes].some(
        (node) =>
          node.nodeType === Node.TEXT_NODE &&
          (node.textContent ?? "").trim() !== "",
      );
      const box = el.getBoundingClientRect();

      if (
        !own ||
        el.closest(".sr-only") ||
        box.width === 0 ||
        box.height === 0
      ) {
        continue;
      }

      let left = box.left;
      let right = box.right;

      for (
        let parent = el.parentElement;
        parent;
        parent = parent.parentElement
      ) {
        if (getComputedStyle(parent).overflowX !== "visible") {
          const clip = parent.getBoundingClientRect();

          left = Math.max(left, clip.left);
          right = Math.min(right, clip.right);
        }
      }

      const text = (el.textContent ?? "").trim().slice(0, 40);
      const outside =
        right > left &&
        (left < -1 || right > width + 1) &&
        !el.closest(".sl-stage-tags");
      const style = getComputedStyle(el);
      const range = document.createRange();
      const inkRight = Math.max(
        ...[...el.childNodes].flatMap((node) => {
          if (node.nodeType !== Node.TEXT_NODE) {
            return [];
          }

          range.selectNodeContents(node);

          return [range.getBoundingClientRect().right];
        }),
      );
      const contentRight =
        box.right -
        Number.parseFloat(style.borderRightWidth) -
        Number.parseFloat(style.paddingRight);
      const spilled =
        style.overflowX === "visible" &&
        (el.scrollWidth > el.clientWidth + 1 ||
          (style.display !== "inline" && inkRight > contentRight + 1));

      if (outside || spilled) {
        found.push(
          `${el.tagName.toLowerCase()} "${text}" ${outside ? `shows at ${Math.round(left)}..${Math.round(right)}` : "spills out of its box"}`,
        );
      }
    }

    return found;
  });
}

async function seenNames(page: Page, selector: string) {
  return page.locator(selector).evaluateAll((els) =>
    els.map((el) => {
      const seen = [...el.querySelectorAll("*"), el]
        .filter((node) => !node.closest(".sr-only"))
        .flatMap((node) =>
          [...node.childNodes].flatMap((child) =>
            child.nodeType === Node.TEXT_NODE ? [child.textContent ?? ""] : [],
          ),
        )
        .join("")
        .trim();
      const cut = el.querySelector(".min-w-0.truncate") ?? el;

      return {
        seen,
        heard: el.getAttribute("aria-label") ?? el.textContent ?? "",
        fits: cut.scrollWidth <= cut.clientWidth + 1,
      };
    }),
  );
}

async function expectToldApart(
  page: Page,
  selector: string,
  full: ReadonlyArray<string>,
  whole: boolean,
): Promise<void> {
  const names = await seenNames(page, selector);

  expect(names.length, selector).toBeGreaterThan(0);
  expect(new Set(names.map((name) => name.seen)).size, selector).toBe(
    names.length,
  );

  for (const name of names) {
    expect(!whole || name.fits, `${selector} "${name.seen}" fits`).toBe(true);
    expect(
      full.some((whole) => name.heard.includes(whole)),
      `${selector} "${name.heard}" keeps the full name`,
    ).toBe(true);
  }
}

async function check(
  page: Page,
  name: string,
  full: ReadonlyArray<string>,
  report: Map<string, Array<string>>,
): Promise<void> {
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.waitForTimeout(400);
    report.set(`${name} ${size.width}`, await spills(page));

    if (name === "team-pick") {
      await expectToldApart(page, "[data-team-list] li", full, true);
      await expectToldApart(page, ".sl-stage-tags [data-tag]", full, false);
    }
  }
}

for (const set of NAME_SETS) {
  test(`sixteen-letter names ${set.label} keep every table screen inside the window`, async ({
    browser,
  }) => {
    test.setTimeout(600_000);
    const report = new Map<string, Array<string>>();

    await walkLongTable(
      browser,
      set.names,
      { reducedMotion: "reduce", viewport: SIZES[0] },
      (page, name) => check(page, name, set.names, report),
    );

    const failures = [...report].filter(([, found]) => found.length > 0);

    expect(failures, JSON.stringify(failures, null, 2)).toEqual([]);
  });
}
