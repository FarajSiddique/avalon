import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { z } from "zod";
import {
  closePlayers,
  holdClock,
  newPlayer,
  onStage,
  releaseClock,
  STAGE_TIMEOUT,
} from "./room-helpers";
import {
  expectNoGameData,
  NARROW,
  NARROW_LOW,
  readStats,
  sceneName,
  settledCounts,
  statsTable,
  WIDE,
} from "./scene-stats";

test.afterEach(closePlayers);

const BUDGET_FILE = "e2e/scene-cost-budget.json";
const budgetPath = path.resolve(import.meta.dirname, "scene-cost-budget.json");
const UPDATE = process.env.SCENE_BUDGET_UPDATE === "1";

test.describe.configure({ mode: UPDATE ? "serial" : "parallel" });

const countsSchema = z.object({ calls: z.number(), triangles: z.number() });
const sceneSchema = z.object({
  team_building: countsSchema,
  assassination: countsSchema,
  game_over: countsSchema,
  ending_peak: countsSchema,
});
const budgetSchema = z.object({
  tolerance: z.number(),
  scenes: z.record(z.string(), sceneSchema),
});

const CHECKPOINTS = [
  "team_building",
  "assassination",
  "game_over",
  "ending_peak",
] as const;

const STEP = 100;
const BEFORE_STRIKE = 2000;
const PAST_END = 6500;

type Checkpoint = (typeof CHECKPOINTS)[number];
type Counts = z.infer<typeof countsSchema>;
type Measured = Record<string, Partial<Record<Checkpoint, Counts>>>;

async function frameAfter(page: Page, ms: number) {
  await page.clock.fastForward(ms);
  const snapshot = await readStats(page);

  if (!snapshot) {
    throw new Error("The scene stats disappeared");
  }

  return snapshot;
}

function readBudget() {
  return budgetSchema.parse(JSON.parse(readFileSync(budgetPath, "utf8")));
}

function overBudget(measured: Measured): Array<string> {
  const budget = readBudget();
  const problems: Array<string> = [];

  for (const [scene, checkpoints] of Object.entries(measured)) {
    const allowed = budget.scenes[scene];

    if (!allowed) {
      problems.push(`${scene}: no budget yet`);
      continue;
    }

    for (const checkpoint of CHECKPOINTS) {
      const counts = checkpoints[checkpoint];
      const limit = allowed[checkpoint];

      if (!counts) {
        continue;
      }

      for (const key of ["calls", "triangles"] as const) {
        const ceiling = Math.floor(limit[key] * (1 + budget.tolerance));

        if (counts[key] > ceiling) {
          problems.push(
            `${scene}, ${checkpoint}: ${counts[key]} ${key}, budget ${limit[key]} (+${budget.tolerance * 100}% = ${ceiling})`,
          );
        }
      }
    }
  }

  return problems;
}

function writeBudget(measured: Measured): void {
  const budget = readBudget();

  for (const [scene, checkpoints] of Object.entries(measured)) {
    const { team_building, assassination, game_over, ending_peak } =
      checkpoints;

    if (!team_building || !assassination || !game_over || !ending_peak) {
      throw new Error(`${scene} is missing a checkpoint`);
    }

    budget.scenes[scene] = {
      team_building,
      assassination,
      game_over,
      ending_peak,
    };
  }

  const scenes = Object.fromEntries(
    Object.entries(budget.scenes).toSorted(([a], [b]) =>
      a.localeCompare(b, "en", { numeric: true }),
    ),
  );

  writeFileSync(
    budgetPath,
    `${JSON.stringify({ ...budget, scenes }, null, 2)}\n`,
  );
}

test("the readout is off without ?stats=1", async ({ browser }) => {
  const { page } = await newPlayer(browser, { viewport: NARROW });
  const host = page.locator("[data-stage-host]");

  await page.goto("/");
  await onStage(page, "hero");
  await expect(host).not.toHaveAttribute("data-scene-stats", /./);
  await expect(page.locator("[data-stats-overlay]")).toHaveCount(0);

  await page.goto("/?stats=1");
  await onStage(page, "hero");
  await expect(host).toHaveAttribute("data-scene-stats", /"calls":\d+/);
  await expect(page.locator("[data-stats-overlay]")).toContainText("Draws");
});

for (const seats of [5, 7, 10]) {
  test(`scene cost stays in budget with ${seats} seats`, async ({
    browser,
  }) => {
    test.setTimeout(720_000);
    const viewports =
      seats === 10 ? [NARROW, WIDE, NARROW_LOW] : [NARROW, WIDE];
    const table = await statsTable(browser, seats, viewports, {}, true);
    const measured: Measured = {};

    const keep = (scene: string, checkpoint: Checkpoint, counts: Counts) => {
      const kept = measured[scene]?.[checkpoint];

      measured[scene] = {
        ...measured[scene],
        [checkpoint]: {
          calls: Math.max(counts.calls, kept?.calls ?? 0),
          triangles: Math.max(counts.triangles, kept?.triangles ?? 0),
        },
      };
    };

    const record = async (checkpoint: Checkpoint) => {
      for (const [index, page] of table.pages.entries()) {
        const scene = sceneName(seats, viewports[index] ?? NARROW);
        const counts = await settledCounts(page);

        await expectNoGameData(page);
        keep(scene, checkpoint, counts);

        if (checkpoint === "game_over") {
          keep(scene, "ending_peak", counts);
        }
      }
    };

    const playEnding = async (merlin: boolean) => {
      for (const page of table.pages) {
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await holdClock(page);
      }

      await table.name(merlin);

      for (const [index, page] of table.pages.entries()) {
        const scene = sceneName(seats, viewports[index] ?? NARROW);
        const ending = merlin ? "hit" : "miss";

        await expect(page.locator("main[data-step='game_over']")).toBeVisible(
          STAGE_TIMEOUT,
        );
        let last = await frameAfter(page, STEP);
        let compiled = last.programs;
        let fresh = false;

        for (let at = STEP; at < PAST_END || !fresh; at += STEP) {
          const frame = await frameAfter(page, STEP);

          fresh = frame.frames !== last.frames;

          if (fresh) {
            keep(scene, "ending_peak", frame.busiest);
          }

          if (at < BEFORE_STRIKE) {
            compiled = frame.programs;
          } else {
            expect(
              frame.programs,
              `${scene}: a shader compiled ${at} ms into the ${ending}`,
            ).toBe(compiled);
          }

          last = frame;
        }

        await page.emulateMedia({ reducedMotion: "reduce" });
        await releaseClock(page);
      }
    };

    await table.confirmAll();
    await record("team_building");

    for (const merlin of [true, false]) {
      if (!merlin) {
        await table.backToLobby();
        await table.startAgain();
        await table.confirmAll();
      }

      await table.winQuests(3);
      await table.onStep("assassination");
      await record("assassination");
      await playEnding(merlin);
      await record("game_over");
    }

    test.info().annotations.push({
      type: "scene cost",
      description: JSON.stringify(measured),
    });

    if (UPDATE) {
      writeBudget(measured);

      return;
    }

    const problems = overBudget(measured);

    if (problems.length > 0) {
      throw new Error(
        `The 3D scene costs more than ${BUDGET_FILE} allows:\n${problems.join("\n")}\nIf the rise is intended, run SCENE_BUDGET_UPDATE=1 pnpm test:e2e e2e/scene-cost.e2e.ts and commit ${BUDGET_FILE} with a line in the PR saying why.`,
      );
    }
  });
}
