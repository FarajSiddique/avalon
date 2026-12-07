import { expect, test, type Locator, type Page } from "@playwright/test";
import { ROLES } from "../src/shared/roles";
import {
  closePlayers,
  confirmAll,
  onStage,
  rejectFiveTeams,
  STAGE_TIMEOUT,
  startGame,
} from "./room-helpers";

/** Phase 3a: the role reveal, the table shell and the holding panel. */

test.afterEach(closePlayers);

const NAMES = ["Wren", "Ansel", "Bram", "Cora", "Dov"];
const ROLE_NAMES = Object.values(ROLES).map((role) => role.name);

/**
 * No role's name in the page: not in its visible text, not in the text of
 * the app (hidden nodes included), and no card face left mounted.
 */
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

/** The tab's title while the page is hidden, then shown again. */
async function hiddenTitle(page: Page): Promise<string> {
  return page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    const title = document.title;

    // Back to the real (visible) state.
    Reflect.deleteProperty(document, "visibilityState");
    document.dispatchEvent(new Event("visibilitychange"));

    return title;
  });
}

/** Press and hold in the middle of an element. */
async function pressOn(page: Page, target: Locator): Promise<void> {
  const box = await target.boundingBox();

  if (!box) {
    throw new Error("Nothing to press");
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
}

/** Diagnostics only: main-thread time per page over a few seconds. */
async function cpu(pages: Array<Page>, label: string) {
  const sessions = await Promise.all(
    pages.map(async (p) => {
      const cdp = await p.context().newCDPSession(p);

      await cdp.send("Performance.enable");

      return cdp;
    }),
  );
  const read = async () =>
    Promise.all(
      sessions.map(async (cdp) => {
        const { metrics } = await cdp.send("Performance.getMetrics");

        return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
      }),
    );
  const before = await read();
  const frames = await Promise.all(
    pages.map((p) =>
      p.evaluate(
        () =>
          new Promise<number>((done) => {
            let n = 0;
            const start = performance.now();

            const tick = (t: number) => {
              n += 1;

              if (t - start < 4000) {
                requestAnimationFrame(tick);
              } else {
                done(n / 4);
              }
            };

            requestAnimationFrame(tick);
          }),
      ),
    ),
  );
  const after = await read();
  const rows = after.map((a, i) => {
    const b = before[i] ?? {};
    const d = (k: string) => Math.round(((a[k] ?? 0) - (b[k] ?? 0)) * 1000);

    return `p${i} fps=${frames[i]} task=${d("TaskDuration")}ms script=${d("ScriptDuration")}ms layout=${d("LayoutDuration")}ms style=${d("RecalcStyleDuration")}ms nodes=${a["Nodes"]} layouts=${(a["LayoutCount"] ?? 0) - (b["LayoutCount"] ?? 0)} styles=${(a["RecalcStyleCount"] ?? 0) - (b["RecalcStyleCount"] ?? 0)}`;
  });

  console.log(`DIAG ${label}\n  ${rows.join("\n  ")}`);
}

test("the role card, confirming, the table shell and the holding panel", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  // Reduced motion holds each scene on one frame. Five animated scenes drawn
  // in software, beside another five-player test on the same CI runner,
  // starve the pages for minutes. Motion is covered by e2e/game.shots.ts.
  const table = await startGame(browser, NAMES, { reducedMotion: "reduce" });
  const [wren, ansel, bram, cora, dov] = table.players;

  if (!wren || !ansel || !bram || !cora || !dov) {
    throw new Error("Five players expected");
  }

  const page = wren.page;

  await cpu(
    table.players.map((p) => p.page),
    "role (5 pages)",
  );
  const card = page.getByRole("button", {
    name: "Your role. Press and hold to see it.",
  });
  const continueButton = page.getByRole("button", {
    name: "Continue to the table",
  });
  const status = page.locator("#role-continue-why");

  // Closed: no role in the page, Continue waits for a hold.
  await expect(page.getByText("For your eyes only")).toBeVisible();
  await expect(card).toBeVisible();
  await expect(continueButton).toBeDisabled();
  await expect(status).toHaveText("Hold the card first.");
  await expectNoRoleName(page);
  expect(await hiddenTitle(page)).toBe("Your role · Avalon");
  expect(await page.title()).toBe("Room · Avalon");

  // Held: the card says who you are. Let go: gone from the page.
  const held = page.locator("main button.sl-skycard");

  await pressOn(page, held);
  await expect(held).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/^You are /)).toBeVisible();
  await page.mouse.up();
  await expect(held).toHaveAttribute("aria-pressed", "false");
  await expectNoRoleName(page);
  await expect(continueButton).toBeEnabled();

  // Confirmed: your pip lights and the table waits on the rest.
  await continueButton.click();
  await expect(status).toHaveText(
    "You’re ready. Waiting for Ansel, Bram, Cora and Dov.",
  );
  await expect(page.locator(".sl-pip[data-on='true']")).toHaveCount(1);
  expect(await hiddenTitle(page)).toBe("Room · Avalon");

  // Three more confirm; Dov's phone sleeps before he does.
  await confirmAll(table, [ansel.page, bram.page, cora.page]);
  await dov.page.close();
  await expect(status).toHaveText("You’re ready. Waiting for Dov (away).");
  await expect(page.locator(".sl-pip[data-on='true']")).toHaveCount(4);

  // Dov comes back to the same seat and confirms: the table opens.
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
  await cpu([page, ansel.page, bram.page, cora.page, back], "table (5 pages)");
  // The leader's own phone prompts them; everyone else waits on the leader.
  await expect(shell.locator("[data-waiting]")).toHaveText(
    /^(Waiting for \S+\.|Your turn: choose two players\.)$/,
  );
  await expect(
    shell.getByRole("button", { name: /^Vote history/ }),
  ).toContainText("No votes yet");
  await expectNoRoleName(page);

  // "Your role" holds to show the card over the table, and lets go of it.
  const peek = shell.locator("button[data-role-peek]");

  await pressOn(page, peek);
  await expect(page.locator("[data-role-peek-card]")).toBeVisible();
  await expect(page.getByText(/^You are /)).toBeVisible();
  await page.mouse.up();
  await expect(page.locator("[data-role-peek-card]")).toHaveCount(0);
  await expectNoRoleName(page);

  // Five rejected teams end the game: every phone shows the same panel.
  await rejectFiveTeams({
    code: table.code,
    players: [wren, ansel, bram, cora, { ...dov, page: back }],
  });

  await cpu(
    [page, ansel.page, bram.page, cora.page, back],
    "after 5 rejections",
  );

  for (const each of [page, ansel.page, bram.page, cora.page, back]) {
    await expect(each.locator("main[data-holding]")).toHaveText(
      "The game goes onThis part of the game isn’t ready yet. The next update finishes it.",
      // A page drawing the scene in software can be slow to show it.
      STAGE_TIMEOUT,
    );
    await expectNoRoleName(each);
  }
});
