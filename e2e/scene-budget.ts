import { test, type Page } from "@playwright/test";

export const SCENE_PAGE_BUDGET = { e2e: 5, screenshots: 3 } as const;

export function sceneBudget(project: string): number {
  const budget = Object.entries(SCENE_PAGE_BUDGET).find(
    ([name]) => name === project,
  )?.[1];

  if (budget === undefined) {
    throw new Error(
      `The Playwright project "${project}" has no scene page budget. Add it to SCENE_PAGE_BUDGET in e2e/scene-budget.ts.`,
    );
  }

  return budget;
}

export async function scenePageCount(page: Page): Promise<number> {
  const browser = page.context().browser();
  const pages = browser
    ? browser.contexts().flatMap((context) => context.pages())
    : page.context().pages();
  const drawing = await Promise.all(
    pages.map(async (open) =>
      open.isClosed()
        ? false
        : (await open.locator("[data-stage-host] canvas").count()) > 0,
    ),
  );

  return drawing.filter(Boolean).length;
}

export async function expectSceneBudget(page: Page): Promise<void> {
  const project = test.info().project.name;
  const budget = sceneBudget(project);
  const count = await scenePageCount(page);

  if (count > budget) {
    throw new Error(
      `${count} pages draw the 3D scene at once, and the ${project} budget is ${budget} (e2e/scene-budget.ts). On CI each one draws in software, and five at once timed out the evidence job (5152976). Seat the other players over sockets (startHeldGame, seatOnPlainPage) and open a game page (openGamePage) only for a phone the test looks at; close it when done.`,
    );
  }
}
