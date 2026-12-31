import { mkdirSync, renameSync } from "node:fs";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  PLAYER_IDS,
  roleViews,
  tableViews,
} from "../src/components/table/table-fixtures";
import { holdFrames } from "./frames";
import { capturer, NAMES, OUT, VIEWPORTS } from "./game-capture";
import { mockedRoom } from "./mock-room";
import {
  closePlayers,
  confirmAll,
  holdSeat,
  newPlayer,
  onStage,
  openGamePage,
  rejectFiveTeams,
  STAGE_TIMEOUT,
  startHeldGame,
  type HeldPlayer,
} from "./room-helpers";

test.afterEach(closePlayers);

test.describe.configure({ mode: "serial" });

async function pressOn(page: Page, target: Locator): Promise<void> {
  const box = await target.boundingBox();

  if (!box) {
    throw new Error("Nothing to press");
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
}

const TIPS = [
  { side: "good", view: tableViews.propose },
  {
    side: "evil",
    view: {
      ...tableViews.propose,
      leaderId: PLAYER_IDS.tobias,
      you: roleViews.assassin.you,
    },
  },
] as const;

const PERCIVALS = [
  {
    side: "with-morgana",
    optionalRoles: ["percival", "morgana"],
    merlinCandidateIds: [PLAYER_IDS.mira, PLAYER_IDS.kay],
    title: "One of these is Merlin",
  },
  {
    side: "without-morgana",
    optionalRoles: ["percival"],
    merlinCandidateIds: [PLAYER_IDS.mira],
    title: "This is Merlin",
  },
] as const;

const roleOf = (player: HeldPlayer) => player.views.at(-1)?.you.role;

for (const viewport of VIEWPORTS) {
  test.describe(`game ${viewport.width}`, { tag: "@3a-role" }, () => {
    test("3a", async ({ browser }) => {
      test.setTimeout(360_000);

      const full = capturer(viewport.width, false);
      const still = capturer(viewport.width, true);

      const capture = async (page: Page, name: string) => {
        await full(page, name);
        await still(page, name);
      };

      const size = {
        viewport,
        deviceScaleFactor: viewport.width < 600 ? 2 : 1,
        reducedMotion: "reduce",
      } as const;
      const table = await startHeldGame(browser, NAMES, size, (host) =>
        host.emulateMedia({ reducedMotion: "no-preference" }),
      );
      const { code, hostPage: page } = table;
      const [wren, ansel, bram, cora, dov] = table.players;

      if (!wren || !ansel || !bram || !cora || !dov) {
        throw new Error("Five players expected");
      }

      await expect(page.locator("main[data-role-stage]")).toHaveAttribute(
        "data-role-stage",
        "arrived",
        STAGE_TIMEOUT,
      );
      await capture(page, "01-role-closed");

      for (const [role, name] of [
        ["merlin", "02-role-held-merlin"],
        ["assassin", "03-role-held-assassin"],
      ] as const) {
        const player = table.players.find((p) => roleOf(p) === role);

        if (!player) {
          throw new Error(`Nobody is ${role}`);
        }

        const holder =
          player === wren ? page : await openGamePage(player, code);

        await pressOn(holder, holder.locator("main button.sl-skycard"));
        await expect(holder.getByText(/^You are /)).toBeVisible();
        await capture(holder, name);
        await holder.mouse.up();

        if (holder !== page) {
          await holder.close();
        }
      }

      await pressOn(page, page.locator("main button.sl-skycard"));
      await expect(page.getByText(/^You are /)).toBeVisible();
      await page.mouse.up();
      await expect(
        page.getByRole("button", { name: "Continue to the table" }),
      ).toBeEnabled();
      await capture(page, "04-role-after-hold");

      await cora.held.close();
      await page.getByRole("button", { name: "Continue to the table" }).click();
      await confirmAll(table.asTable(), [ansel.held, bram.held]);
      await expect(page.locator("#role-continue-why")).toHaveText(
        "You’re ready. Waiting for Cora (away) and Dov.",
      );
      await capture(page, "05-role-confirmed-away");

      cora.held = (await holdSeat(cora.context, code)).page;
      await confirmAll(table.asTable(), [cora.held, dov.held]);
      await onStage(page, "table");
      await expect(page.locator("[data-turn-line]")).toBeVisible();
      await capture(page, "06-table-shell");

      await pressOn(page, page.locator("main button[data-role-peek]"));
      await expect(page.locator("[data-role-peek-card]")).toBeVisible();
      await capture(page, "07-table-your-role-held");
      await page.mouse.up();
      await expect(page.locator("[data-role-peek-card]")).toHaveCount(0);

      await rejectFiveTeams(table.asTable());
      const round = page.getByRole("region", { name: "The round" });

      await expect(round).toBeVisible(STAGE_TIMEOUT);

      await expect(page.locator("[data-tally]")).toContainText(
        "Five teams rejected in a row.",
        STAGE_TIMEOUT,
      );

      await expect(page.locator("[data-vote-reveal]")).toHaveCount(
        0,
        STAGE_TIMEOUT,
      );
      await expect(page.locator("[data-verdict]")).toHaveAttribute(
        "data-reason",
        "five_rejections",
        STAGE_TIMEOUT,
      );
      await expect(page.locator("[data-roles] [data-side]")).toHaveCount(2);
      await capture(page, "08-game-over-five-rejections");
    });

    for (const { side, view } of TIPS) {
      test(`role tip, ${side}`, async ({ browser }) => {
        const { page } = await newPlayer(browser, {
          viewport,
          deviceScaleFactor: viewport.width < 600 ? 2 : 1,
          reducedMotion: "reduce",
        });
        const still = capturer(viewport.width, true);
        const card = page.locator("[data-role-peek-card]");

        await mockedRoom(page, view, { clock: "frozen" });
        await onStage(page, "table");
        await still(page, `09-role-tip-${side}-rest`);
        await pressOn(page, page.locator("main button[data-role-peek]"));
        await expect(card.locator("[data-role-tip]")).toBeVisible();
        await still(page, `10-role-tip-${side}-held`);
        await page.mouse.up();
        await expect(card).toHaveCount(0);
      });
    }

    for (const percival of PERCIVALS) {
      test(`Percival's card, ${percival.side}`, async ({ browser }) => {
        const { page } = await newPlayer(browser, {
          viewport,
          deviceScaleFactor: viewport.width < 600 ? 2 : 1,
          reducedMotion: "reduce",
        });
        const still = capturer(viewport.width, true);
        const card = page.locator("[data-role-peek-card]");
        const base = tableViews.propose;

        await mockedRoom(
          page,
          {
            ...base,
            settings: {
              ...base.settings,
              optionalRoles: [...percival.optionalRoles],
            },
            you: {
              ...base.you,
              role: "percival",
              alignment: "good",
              knowledge: {
                kind: "percival",
                merlinCandidateIds: [...percival.merlinCandidateIds],
              },
            },
          },
          { clock: "frozen" },
        );
        await onStage(page, "table");
        await pressOn(page, page.locator("main button[data-role-peek]"));
        await expect(card).toContainText(percival.title);
        await still(page, `12-percival-${percival.side}-held`);
        await page.mouse.up();
        await expect(card).toHaveCount(0);
      });
    }

    test("role tip, hold and release", async ({ browser }) => {
      test.setTimeout(180_000);

      const { page } = await newPlayer(browser, {
        viewport,
        reducedMotion: "no-preference",
        recordVideo: { dir: test.info().outputPath("raw"), size: viewport },
      });
      const card = page.locator("[data-role-peek-card]");

      await mockedRoom(page, tableViews.propose);
      await onStage(page, "table");
      await holdFrames(page, 1000);

      for (let times = 0; times < 2; times += 1) {
        await pressOn(page, page.locator("main button[data-role-peek]"));
        await expect(card.locator("[data-role-tip]")).toBeVisible();
        await holdFrames(page, 1800);
        await page.mouse.up();
        await expect(card).toHaveCount(0);
        await holdFrames(page, 800);
      }

      const video = page.video();

      await page.context().close();

      if (video) {
        mkdirSync(OUT, { recursive: true });
        renameSync(
          await video.path(),
          path.join(OUT, `11-role-tip-hold-${viewport.width}.webm`),
        );
      }
    });
  });
}
