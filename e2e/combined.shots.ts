import { renameSync } from "node:fs";
import {
  expect,
  test,
  type Browser,
  type BrowserContextOptions,
  type Locator,
  type Page,
} from "@playwright/test";
import { pickLook } from "./look-helpers";
import { SCENE_SETTINGS_KEY } from "../src/client/storage-keys";
import {
  RESULT_TIMELINE,
  REVEAL_TIMELINE,
} from "../src/components/table/timelines";
import { capturer, NAMES, VIEWPORTS } from "./game-capture";
import { isEvil } from "./lady-table";
import { loseContext, restoreContext } from "./lose-context";
import { questTableKeeping, roleOf, round, type Seat } from "./quest-table";
import {
  closePlayers,
  confirmAll,
  createRoom,
  field,
  holdClock,
  newPlayer,
  onStage,
  openGamePage,
  players,
  sendRequest,
  STAGE_TIMEOUT,
  startHeldGame,
} from "./room-helpers";
import { TABLE_NAMES } from "./scene-stats";

test.afterEach(closePlayers);

type Viewport = (typeof VIEWPORTS)[number];

const TEN_SIZES = [3, 4, 4, 5, 5];
const FIRST_TEAM = 3;
const SWAY_HOLD = 750;

const stage = (page: Page) => page.locator("[data-stage-host]");
const picker = (page: Page) => page.getByRole("dialog", { name: "Your look" });

async function settled(page: Page): Promise<void> {
  await expect(stage(page)).not.toHaveAttribute("data-moving", /.*/, {
    timeout: 20_000,
  });
  await expect(stage(page)).not.toHaveAttribute("data-stage", "flying", {
    timeout: 20_000,
  });
}

async function stillCanvas(canvas: Locator): Promise<Buffer> {
  let last = await canvas.screenshot();

  await expect
    .poll(
      async () => {
        const next = await canvas.screenshot();
        const unchanged = next.equals(last);

        last = next;

        return unchanged;
      },
      { timeout: 20_000 },
    )
    .toBe(true);

  return last;
}

async function holdOnScreen(page: Page, millis: number): Promise<void> {
  await page.evaluate(
    (hold) =>
      new Promise<void>((done) => {
        let start: number | null = null;
        let drawn = 0;

        const tick = (now: number) => {
          start ??= now;
          drawn += 1;

          if (drawn >= 2 && now - start >= hold) {
            done();
          } else {
            requestAnimationFrame(tick);
          }
        };

        requestAnimationFrame(tick);
      }),
    millis,
  );
}

async function resize(
  page: Page,
  viewport: { width: number; height: number },
): Promise<void> {
  await page.setViewportSize(viewport);
  await holdOnScreen(page, 0);
}

async function keepVideo(page: Page): Promise<void> {
  const video = page.video();

  await page.context().close();

  if (video) {
    renameSync(await video.path(), test.info().outputPath("video.webm"));
  }
}

async function expectNoRolesShown(page: Page): Promise<void> {
  await expect(page.locator("[data-tag] [data-role]")).toHaveCount(0);
}

async function over(page: Page, reason: string, seats: number): Promise<void> {
  const verdict = page.locator("[data-verdict]");

  await expect(verdict).toHaveAttribute("data-reason", reason, STAGE_TIMEOUT);
  await expect(verdict).toHaveAttribute("data-motion", "still", STAGE_TIMEOUT);
  await expect(page.locator("[data-tag] [data-role]")).toHaveCount(seats);
}

async function swaying(
  page: Page,
  sway: number,
  stageName: string,
): Promise<void> {
  const wanted = JSON.stringify({ sway });
  const stored = await page.evaluate(
    (key) => localStorage.getItem(key),
    SCENE_SETTINGS_KEY,
  );

  if ((stored ?? JSON.stringify({ sway: 1 })) !== wanted) {
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
      SCENE_SETTINGS_KEY,
      wanted,
    ] as const);
    await page.reload();
  }

  await onStage(page, stageName);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await settled(page);
}

function sized(viewport: Viewport): BrowserContextOptions {
  return { viewport, deviceScaleFactor: viewport.width < 600 ? 2 : 1 };
}

async function tenSeats(
  browser: Browser,
  viewport: Viewport,
  lady: boolean,
): Promise<ReturnType<typeof tenSeatHelpers>> {
  const table = await questTableKeeping(browser, sized(viewport), () => false, {
    names: TABLE_NAMES,
    beforeStart: async (host) => {
      const code = new URL(host.url()).pathname.split("/").at(-1) ?? "";
      const sent = await sendRequest(host, code, "lobby:settings", {
        optionalRoles: [],
        ladyOfTheLake: lady,
      });

      expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
    },
  });

  return tenSeatHelpers(table);
}

function tenSeatHelpers(table: Awaited<ReturnType<typeof questTableKeeping>>) {
  const { seats, act, now, voteOn, code } = table;

  const byId = (id: string | null | undefined): Seat => {
    const seat = seats.find((s) => s.id === id);

    if (!seat) {
      throw new Error(`No seat ${id}`);
    }

    return seat;
  };

  const withRole = (role: string): Seat => {
    const seat = seats.find((s) => roleOf(s) === role);

    if (!seat) {
      throw new Error(`Nobody is ${role}`);
    }

    return seat;
  };

  const goods = seats.filter((s) => !isEvil(s));

  const phase = async (name: string) => {
    await expect
      .poll(async () => (await now()).phase?.name, STAGE_TIMEOUT)
      .toBe(name);
  };

  const open = async (seat: Seat, step: string) => {
    const page = await openGamePage(seat, code);

    await expect(page.locator(`main[data-step='${step}']`)).toBeVisible(
      STAGE_TIMEOUT,
    );

    return page;
  };

  const quest = async (index: number) => {
    const team = goods.slice(0, TEN_SIZES[index] ?? 3);

    await voteOn(team, "approve");

    for (const seat of team) {
      await act(seat, { type: "play_card", card: "success" });
    }
  };

  return { ...table, byId, withRole, goods, phase, open, quest };
}

for (const viewport of VIEWPORTS) {
  test.describe(`combined ${viewport.width}`, { tag: "@203-combined" }, () => {
    const capture = capturer(viewport.width, false);
    const still = capturer(viewport.width, true);

    test("ten seats, the Lady and Merlin named", async ({ browser }) => {
      test.setTimeout(900_000);
      const t = await tenSeats(browser, viewport, true);

      await t.confirmAll();
      const leader = t.byId((await t.now()).leaderId);
      const lead = await t.open(leader, "team_building");

      await settled(lead);
      await expectNoRolesShown(lead);
      await capture(lead, "203-ten-table");

      const team = [
        leader,
        ...t.goods.filter((s) => s !== leader).slice(0, FIRST_TEAM - 1),
      ];

      const hide = lead.getByRole("button", {
        name: "Hide the round, show the table",
      });

      if (await hide.isVisible()) {
        await hide.click();
        await expect(
          lead.getByRole("button", { name: /^Show the round/ }),
        ).toBeVisible();
      }

      for (const member of team) {
        const tag = lead.locator(`button[data-tag='${member.id}']`);

        await tag.click();
        await expect(tag).toHaveAttribute("aria-pressed", "true");
      }

      await settled(lead);
      await capture(lead, "203-ten-team-picked");
      const show = lead.getByRole("button", { name: /^Show the round/ });

      if (await show.isVisible()) {
        await show.click();
      }

      await lead.getByRole("button", { name: "Propose this team" }).click();
      await expect(lead.locator("main[data-step='team_vote']")).toBeVisible(
        STAGE_TIMEOUT,
      );

      await holdClock(lead);

      for (const seat of t.seats) {
        await t.act(seat, { type: "vote", vote: "approve" });
      }

      await expect(lead.locator("[data-vote-reveal]")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await lead.clock.fastForward(REVEAL_TIMELINE.end);
      await expectNoRolesShown(lead);
      await capture(lead, "203-ten-vote");
      await lead.clock.fastForward(REVEAL_TIMELINE.rest);
      await expect(lead.locator("[data-vote-reveal]")).toHaveCount(0);

      for (const seat of team) {
        await t.act(seat, { type: "play_card", card: "success" });
      }

      const reveal = lead.locator("[data-quest-reveal]");

      await expect(reveal).toBeVisible(STAGE_TIMEOUT);
      await lead.clock.fastForward(RESULT_TIMELINE.end);

      await expect(reveal).toHaveAttribute(
        "data-quest-reveal",
        "success",
        STAGE_TIMEOUT,
      );
      await expect(reveal).toHaveAttribute(
        "data-motion",
        "still",
        STAGE_TIMEOUT,
      );
      await expectNoRolesShown(lead);
      await capture(lead, "203-ten-quest");
      await lead.close();

      await t.quest(1);
      await t.phase("lady");
      const view = await t.now();
      const holder = t.byId(view.ladyHolderId);
      const target = t.byId(view.phase?.eligibleIds?.[0]);
      const holderPage = await t.open(holder, "lady");

      await settled(holderPage);
      await holderPage.locator(`[data-lady-row='${target.id}']`).click();
      await expectNoRolesShown(holderPage);
      await capture(holderPage, "203-ten-lady");
      await holderPage.close();
      await t.act(holder, { type: "lady_examine", targetId: target.id });

      await t.quest(2);
      await t.phase("assassination");
      const assassin = t.withRole("assassin");
      const assassinPage = await t.open(assassin, "assassination");

      await settled(assassinPage);
      await expect(assassinPage.locator("[data-tag] [data-role]")).toHaveCount(
        0,
      );
      await capture(assassinPage, "203-ten-assassin");
      await t.act(assassin, {
        type: "assassinate",
        targetId: t.withRole("merlin").id,
      });
      await over(assassinPage, "merlin_assassinated", TABLE_NAMES.length);
      await still(assassinPage, "203-ten-merlin-named");
      await capture(assassinPage, "203-ten-merlin-named");
    });

    test("ten seats, Merlin survives, back to lobby", async ({ browser }) => {
      test.setTimeout(900_000);
      const t = await tenSeats(browser, viewport, false);

      await t.confirmAll();
      await t.quest(0);
      await t.quest(1);
      await t.quest(2);
      await t.phase("assassination");
      const merlin = t.withRole("merlin");
      const wrong = t.goods.find((s) => s !== merlin);
      const [host] = t.seats;

      if (!wrong || !host) {
        throw new Error("A host and a Good player who is not Merlin");
      }

      const hostPage = await t.open(host, "assassination");

      await t.act(t.withRole("assassin"), {
        type: "assassinate",
        targetId: wrong.id,
      });
      await over(hostPage, "merlin_survived", TABLE_NAMES.length);
      await still(hostPage, "203-ten-merlin-survives");
      await capture(hostPage, "203-ten-merlin-survives");
      await round(hostPage)
        .getByRole("button", { name: "Back to lobby" })
        .click();
      await expect(stage(hostPage)).toHaveAttribute(
        "data-stage",
        "lobby",
        STAGE_TIMEOUT,
      );
      await expect(players(hostPage)).toHaveCount(TABLE_NAMES.length);
      await settled(hostPage);
      await expectNoRolesShown(hostPage);
      await capture(hostPage, "203-ten-lobby-again");
    });
  });

  test.describe(
    `combined scene ${viewport.width}`,
    { tag: "@203-combined-scene" },
    () => {
      const capture = capturer(viewport.width, false);

      test("a new look, seen by another player", async ({ browser }) => {
        test.setTimeout(300_000);
        const still = { ...sized(viewport), reducedMotion: "reduce" } as const;
        const host = await newPlayer(browser, still);
        const code = await createRoom(host.page, "Wren");
        const guest = await newPlayer(browser, still);

        await guest.page.goto(`/room/${code}`);
        await onStage(guest.page, "lobby");
        await field(guest.page, "Your name").fill("Ansel");
        await guest.page.getByRole("button", { name: "Join room" }).click();
        await expect(players(host.page)).toHaveCount(2, STAGE_TIMEOUT);
        await settled(host.page);
        const canvas = host.page.locator("[data-stage-host] canvas");
        const before = await stillCanvas(canvas);

        await capture(host.page, "203-look-before");

        await guest.page.getByRole("button", { name: /^Your look/ }).click();
        await pickLook(picker(guest.page), "headwear:wizard");
        await picker(guest.page).getByRole("button", { name: "Done" }).click();
        await expect(picker(guest.page)).toHaveCount(0);

        await expect
          .poll(async () => (await canvas.screenshot()).equals(before), {
            timeout: 20_000,
          })
          .toBe(false);
        await settled(host.page);
        await stillCanvas(canvas);
        await capture(host.page, "203-look-after");
      });

      test("low tier, a resize and a graphics reset", async ({ browser }) => {
        test.setTimeout(300_000);
        const table = await startHeldGame(browser, NAMES, {
          ...sized(viewport),
          reducedMotion: "reduce",
        });
        const page = table.hostPage;

        await confirmAll(table.asTable());
        await page.goto(`/room/${table.code}?stats=1&tier=low`);
        await onStage(page, "table");
        await expect(page.locator("[data-stats-overlay]")).toContainText("low");
        await settled(page);
        await capture(page, "203-low-table");

        const turned = { width: viewport.height, height: viewport.width };

        await resize(page, turned);
        await settled(page);
        await capture(page, "203-low-turned");
        await resize(page, viewport);
        await settled(page);

        await loseContext(page);
        const notice = page.locator("[data-stage-recovery='lost']");

        await expect(notice).toBeVisible(STAGE_TIMEOUT);
        await expect(page.locator("[data-turn-line]")).toBeVisible();
        await capture(page, "203-graphics-lost");
        await restoreContext(page);
        await expect(page.locator("[data-stage-recovery]")).toHaveCount(
          0,
          STAGE_TIMEOUT,
        );
        await settled(page);
        await capture(page, "203-graphics-back");
      });
    },
  );

  test.describe(
    `combined motion ${viewport.width}`,
    { tag: "@203-combined-motion" },
    () => {
      const capture = capturer(viewport.width, false);

      test("leaving mid-game flies back over the pines", async ({
        browser,
      }) => {
        test.setTimeout(300_000);
        const table = await startHeldGame(browser, NAMES, {
          ...sized(viewport),
          reducedMotion: "reduce",
          recordVideo: { dir: test.info().outputPath("raw"), size: viewport },
        });
        const page = table.hostPage;

        await confirmAll(table.asTable());
        await onStage(page, "table");
        await expect(page.locator("[data-turn-line]")).toBeVisible(
          STAGE_TIMEOUT,
        );
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await settled(page);
        await page.goBack();
        await onStage(page, "hero");
        await expect(
          page.getByRole("button", { name: "Create a room" }),
        ).toBeVisible();
        await settled(page);
        await capture(page, "203-left-landing");
        await keepVideo(page);
      });

      test("idle sway, default and most", async ({ browser }) => {
        test.setTimeout(300_000);

        const table = await startHeldGame(
          browser,
          NAMES,
          {
            ...sized(viewport),
            reducedMotion: "reduce",
            recordVideo: { dir: test.info().outputPath("raw"), size: viewport },
          },
          async (host) => {
            for (const sway of [1, 2]) {
              await swaying(host, sway, "lobby");
              await host.getByRole("button", { name: /^Your look/ }).click();
              await expect(stage(host)).toHaveAttribute(
                "data-shot",
                "portrait",
              );
              await settled(host);
              await holdOnScreen(host, SWAY_HOLD);
              await capture(host, `203-sway-${sway}-portrait`);
              await picker(host).getByRole("button", { name: "Done" }).click();
              await expect(picker(host)).toHaveCount(0);
            }
          },
        );
        const page = table.hostPage;

        await confirmAll(table.asTable());

        for (const sway of [2, 1]) {
          await swaying(page, sway, "table");
          await holdOnScreen(page, SWAY_HOLD);
          await capture(page, `203-sway-${sway}-table`);
        }

        await keepVideo(page);
      });
    },
  );
}
