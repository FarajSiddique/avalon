import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { z } from "zod";
import { closePlayers, newPlayer, onStage } from "./room-helpers";
import {
  expectNoGameData,
  NARROW,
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
  ending_peak: z.string(),
});
const budgetSchema = z.object({
  tolerance: z.number(),
  scenes: z.record(z.string(), sceneSchema),
});

const CHECKPOINTS = ["team_building", "assassination", "game_over"] as const;

type Checkpoint = (typeof CHECKPOINTS)[number];
type Counts = z.infer<typeof countsSchema>;
type Measured = Record<string, Partial<Record<Checkpoint, Counts>>>;

const ENDING_STUB =
  "pending: PR 3 seeks the ending to its peak and sets this budget";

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
    const { team_building, assassination, game_over } = checkpoints;

    if (!team_building || !assassination || !game_over) {
      throw new Error(`${scene} is missing a checkpoint`);
    }

    budget.scenes[scene] = {
      team_building,
      assassination,
      game_over,
      ending_peak: budget.scenes[scene]?.ending_peak ?? ENDING_STUB,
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
    test.setTimeout(360_000);
    const viewports = [NARROW, WIDE];
    const table = await statsTable(browser, seats, viewports);
    const measured: Measured = {};

    const record = async (checkpoint: Checkpoint) => {
      for (const [index, page] of table.pages.entries()) {
        const width = viewports[index]?.width ?? 0;
        const scene = `${seats} seats, ${width} px`;
        const counts = await settledCounts(page);

        await expectNoGameData(page);

        measured[scene] = {
          ...measured[scene],
          [checkpoint]: { calls: counts.calls, triangles: counts.triangles },
        };
      }
    };

    await table.confirmAll();
    await record("team_building");
    await table.winQuests(3);
    await table.onStep("assassination");
    await record("assassination");
    await table.assassinate(true);
    await record("game_over");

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
