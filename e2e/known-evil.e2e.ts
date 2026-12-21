import { expect, test, type Browser, type Page } from "@playwright/test";
import { ROLES, type Role } from "../src/shared/roles";
import { questTableKeeping, type Seat } from "./quest-table";
import { closePlayers, sendRequest, STAGE_TIMEOUT } from "./room-helpers";

test.afterEach(closePlayers);

const TEN = [
  "Wren",
  "Ansel",
  "Bram",
  "Cora",
  "Dov",
  "Esme",
  "Kay",
  "Lark",
  "Mira",
  "Nell",
];
const SIZES = [3, 4, 4, 5, 5];
const VIEWPORT = { viewport: { width: 1440, height: 900 } };

function evil(seat: Seat): boolean {
  return ROLES[seat.role].alignment === "evil";
}

function expectedMarks(
  viewer: Seat,
  seats: ReadonlyArray<Seat>,
): Array<string> {
  const others = seats.filter((s) => s !== viewer && evil(s));
  const seen: Partial<Record<Role, (s: Seat) => boolean>> = {
    merlin: (s) => s.role !== "mordred",
    assassin: (s) => s.role !== "oberon",
    morgana: (s) => s.role !== "oberon",
    mordred: (s) => s.role !== "oberon",
  };
  const sees = seen[viewer.role];
  const allies = sees ? others.flatMap((s) => (sees(s) ? [s.id] : [])) : [];

  return [...allies, ...(evil(viewer) ? [viewer.id] : [])].toSorted();
}

async function markedTags(page: Page): Promise<Array<string>> {
  return page
    .locator("[data-tag]:has([data-known-evil])")
    .evaluateAll((tags) =>
      tags.map((tag) => tag.getAttribute("data-tag") ?? "").toSorted(),
    );
}

async function markedRows(page: Page): Promise<Array<string>> {
  return page
    .locator("[data-team-list] [data-known-evil]")
    .evaluateAll((rows) =>
      rows
        .map(
          (row) =>
            row.textContent
              ?.replace(", Evil", "")
              .replace(" (you)", "")
              .trim() ?? "",
        )
        .toSorted(),
    );
}

async function tagName(page: Page, id: string): Promise<string> {
  return page
    .locator(`[data-tag='${id}']`)
    .evaluate(
      (tag) =>
        tag.getAttribute("aria-label") ??
        tag.querySelector(":scope > .sr-only")?.textContent ??
        "",
    );
}

async function expectMarksOn(
  seat: Seat,
  code: string,
  expected: ReadonlyArray<string>,
): Promise<void> {
  const page = await seat.context.newPage();

  await page.goto(`/room/${code}`);
  await expect(page.locator("main[data-step='team_building']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await expect.poll(() => markedTags(page)).toEqual(expected.toSorted());
  await page.close();
}

async function tenSeatTable(browser: Browser) {
  return questTableKeeping(browser, VIEWPORT, () => false, {
    names: TEN,
    beforeStart: async (host) => {
      const code = new URL(host.url()).pathname.split("/").at(-1) ?? "";
      const sent = await sendRequest(host, code, "lobby:settings", {
        optionalRoles: ["percival", "morgana", "mordred", "oberon"],
        ladyOfTheLake: true,
      });

      expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
    },
  });
}

test("each player's table marks exactly the Evil players they know, and keeps them after a reload", async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const t = await tenSeatTable(browser);
  const { code, seats } = t;

  await t.confirmAll();

  const mordred = seats.find((s) => s.role === "mordred");
  const oberon = seats.find((s) => s.role === "oberon");

  if (!mordred || !oberon) {
    throw new Error("A ten-seat table with Mordred and Oberon");
  }

  const checked = new Set<Role>();

  for (const seat of seats) {
    if (checked.has(seat.role) && seat.role === "servant") {
      continue;
    }

    checked.add(seat.role);
    const page = await seat.context.newPage();

    await page.goto(`/room/${code}`);
    await expect(page.locator("main[data-step='team_building']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    const expected = expectedMarks(seat, seats);
    const names = expected
      .map((id) => seats.find((s) => s.id === id)?.name ?? "")
      .toSorted();

    await expect.poll(() => markedTags(page)).toEqual(expected);
    await expect.poll(() => markedRows(page)).toEqual(names);

    for (const id of expected) {
      expect(await tagName(page, id)).toMatch(/, Evil\b/);
    }

    if (seat.role === "merlin") {
      expect(expected).not.toContain(mordred.id);
      expect(expected).toHaveLength(3);
      await page.reload();
      await expect(page.locator("main[data-step='team_building']")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await expect.poll(() => markedTags(page)).toEqual(expected);
    }

    if (["assassin", "morgana", "mordred"].includes(seat.role)) {
      expect(expected).not.toContain(oberon.id);
      expect(expected).toHaveLength(3);
      expect(expected).toContain(seat.id);
    }

    if (seat.role === "oberon") {
      expect(expected).toEqual([seat.id]);
    }

    if (["percival", "servant"].includes(seat.role)) {
      expect(expected).toEqual([]);
    }

    await page.close();
  }

  expect([...checked].toSorted()).toEqual(
    [
      "assassin",
      "merlin",
      "mordred",
      "morgana",
      "oberon",
      "percival",
      "servant",
    ].toSorted(),
  );
});

test("a Lady answer of Evil marks that seat for the holder, and an answer of Good marks nothing", async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const t = await tenSeatTable(browser);
  const { code, seats, act, now, voteOn } = t;

  await t.confirmAll();
  const goods = seats.filter((s) => !evil(s));
  const evils = seats.filter(evil);

  const quest = async (index: number, fails: number) => {
    const size = SIZES[index] ?? 3;
    const team = [...evils.slice(0, fails), ...goods].slice(0, size);

    await voteOn(team, "approve");

    for (const [i, seat] of team.entries()) {
      await act(seat, {
        type: "play_card",
        card: i < fails ? "fail" : "success",
      });
    }
  };

  const holder = async (): Promise<Seat> => {
    await expect
      .poll(async () => (await now()).phase?.name, STAGE_TIMEOUT)
      .toBe("lady");
    const id = (await now()).ladyHolderId;
    const seat = seats.find((s) => s.id === id);

    if (!seat) {
      throw new Error("No Lady holder");
    }

    return seat;
  };

  await quest(0, 0);
  await quest(1, 0);
  const first = await holder();
  const good = goods.find((s) => s !== first);

  if (!good) {
    throw new Error("A Good player to examine");
  }

  await act(first, { type: "lady_examine", targetId: good.id });
  await expect.poll(() => first.views.at(-1)?.you.ladyResults?.length).toBe(1);
  await expectMarksOn(first, code, expectedMarks(first, seats));

  await quest(2, 1);
  const second = await holder();

  expect(second).toBe(good);
  const known = new Set(expectedMarks(second, seats));
  const hidden = evils.find((s) => s !== second && !known.has(s.id));

  if (!hidden) {
    throw new Error("An Evil player the second holder does not know");
  }

  await act(second, { type: "lady_examine", targetId: hidden.id });
  await expect.poll(() => second.views.at(-1)?.you.ladyResults?.length).toBe(1);
  await expectMarksOn(second, code, [...known, hidden.id]);
});
