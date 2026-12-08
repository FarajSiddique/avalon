import { expect, test, type Locator, type Page } from "@playwright/test";
import { ROLES } from "../src/shared/roles";
import { MAX_REJECTIONS } from "../src/shared/constants";
import {
  closePlayers,
  confirmAll,
  holdSeat,
  onStage,
  rejectFiveTeams,
  STAGE_TIMEOUT,
  startGame,
} from "./room-helpers";

test.afterEach(closePlayers);

const NAMES = ["Wren", "Ansel", "Bram", "Cora", "Dov"];
const ROLE_NAMES = Object.values(ROLES).map((role) => role.name);

async function expectNoRoleName(page: Page): Promise<void> {
  const texts = await page.evaluate(() => [
    document.body.innerText,
    document.querySelector("[data-app-shell]")?.textContent ?? "",
  ]);

  for (const text of texts) {
    for (const name of ROLE_NAMES) {
      expect(text, `"${name}" in the page`).not.toContain(name);
    }
  }

  await expect(page.locator(".sl-skycard__face")).toHaveCount(0);
  await expect(page.locator("[data-role-peek-card]")).toHaveCount(0);
}

async function hiddenTitle(page: Page): Promise<string> {
  return page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    const title = document.title;

    Reflect.deleteProperty(document, "visibilityState");
    document.dispatchEvent(new Event("visibilitychange"));

    return title;
  });
}

async function pressOn(page: Page, target: Locator): Promise<void> {
  const box = await target.boundingBox();

  if (!box) {
    throw new Error("Nothing to press");
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
}

test("the role card, confirming, the table shell and five rejections to game over", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const table = await startGame(browser, NAMES, { reducedMotion: "reduce" });
  const [wren, ansel, bram, cora, dov] = table.players;

  if (!wren || !ansel || !bram || !cora || !dov) {
    throw new Error("Five players expected");
  }

  const others = [];

  for (const player of [ansel, bram, cora]) {
    others.push(await holdSeat(player.context, table.code));
    await player.page.close();
  }

  const page = wren.page;
  const card = page.getByRole("button", {
    name: "Your role. Press and hold to see it.",
  });
  const continueButton = page.getByRole("button", {
    name: "Continue to the table",
  });
  const status = page.locator("#role-continue-why");

  await expect(page.getByText("For your eyes only")).toBeVisible();
  await expect(card).toBeVisible();
  await expect(continueButton).toBeDisabled();
  await expect(status).toHaveText("Hold the card first.");
  await expectNoRoleName(page);
  expect(await hiddenTitle(page)).toBe("Your role · Avalon");
  expect(await page.title()).toBe("Room · Avalon");

  const held = page.locator("main button.sl-skycard");

  await pressOn(page, held);
  await expect(held).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/^You are /)).toBeVisible();
  await page.mouse.up();
  await expect(held).toHaveAttribute("aria-pressed", "false");
  await expectNoRoleName(page);
  await expect(continueButton).toBeEnabled();

  await continueButton.click();
  await expect(status).toHaveText(
    "You’re ready. Waiting for Ansel, Bram, Cora and Dov.",
  );
  await expect(page.locator(".sl-pip[data-on='true']")).toHaveCount(1);
  expect(await hiddenTitle(page)).toBe("Room · Avalon");

  await confirmAll(
    table,
    others.map((other) => other.page),
  );
  await dov.page.close();
  await expect(status).toHaveText("You’re ready. Waiting for Dov (away).");
  await expect(page.locator(".sl-pip[data-on='true']")).toHaveCount(4);

  const back = await dov.context.newPage();

  await back.goto(`/room/${table.code}`);
  await expect(back.getByRole("heading", { name: "Your role" })).toBeVisible(
    STAGE_TIMEOUT,
  );
  await confirmAll(table, [back]);
  await onStage(page, "table");

  const shell = page.locator("main[data-step='team_building']");

  await expect(shell).toBeVisible();
  await expect(shell.locator("[data-turn-line]")).toHaveText(
    /^(You lead|(Wren|Ansel|Bram|Cora|Dov) leads)\. Next: \S+, then \S+\.$/,
  );
  await expect(shell.getByText("Rejected 0 of 5")).toBeVisible();
  await expect(shell.locator("[data-waiting]")).toHaveText(
    /^(Waiting for \S+\.|0 of 2 chosen)$/,
  );
  await expect(
    shell.getByRole("button", { name: /^Vote history/ }),
  ).toContainText("No votes yet");
  await expectNoRoleName(page);

  const peek = shell.locator("button[data-role-peek]");

  await pressOn(page, peek);
  await expect(page.locator("[data-role-peek-card]")).toBeVisible();
  await expect(page.getByText(/^You are /)).toBeVisible();
  await page.mouse.up();
  await expect(page.locator("[data-role-peek-card]")).toHaveCount(0);
  await expectNoRoleName(page);

  const over = await rejectFiveTeams({
    code: table.code,
    players: [wren, ansel, bram, cora, { ...dov, page: back }],
  });

  expect(over?.phase?.name).toBe("game_over");

  for (const other of others) {
    await expect.poll(() => other.views.at(-1)?.phase?.name).toBe("game_over");
  }

  for (const each of [page, back]) {
    const holding = each.getByRole("region", { name: "The round" });

    for (let count = 1; count < MAX_REJECTIONS; count++) {
      await expect(holding.locator("[data-tally]")).toContainText(
        `Rejected ${count} of ${MAX_REJECTIONS}.`,
        STAGE_TIMEOUT,
      );
      await holding.getByRole("button", { name: "Continue" }).click();
    }

    await expect(holding.locator("[data-vote-reveal]")).toHaveAttribute(
      "data-vote-reveal",
      "rejected",
      STAGE_TIMEOUT,
    );
    await expect(holding.locator("[data-tally]")).toHaveText(
      "Rejected 0 to 5.Five teams rejected in a row.",
    );
    await holding.getByRole("button", { name: "Continue" }).click();
    const verdict = each.locator("[data-verdict]");

    await expect(verdict).toHaveAttribute(
      "data-verdict",
      "evil",
      STAGE_TIMEOUT,
    );
    await expect(verdict).toHaveAttribute("data-reason", "five_rejections");
    await expect(verdict.locator("[data-verdict-line]")).toHaveText(
      "Five teams were rejected in a row.",
    );
    await expect(each.locator("[data-roles] [data-side]")).toHaveCount(2);
    await expect(each.locator("[data-tag] [data-role]")).toHaveCount(5);
  }
});
