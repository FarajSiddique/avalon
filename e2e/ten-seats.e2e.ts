import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  closePlayers,
  confirmAll,
  currentView,
  openGamePage,
  sendRequest,
  STAGE_TIMEOUT,
  startHeldGame,
  type HeldPlayer,
} from "./room-helpers";

test.afterEach(closePlayers);

const NAMES = [
  "Wren",
  "Ansel",
  "Bram",
  "Cora",
  "Dov",
  "Elsie",
  "Finch",
  "Greer",
  "Hale",
  "Ivo",
];

const SIZES = [
  { width: 390, height: 844 },
  { width: 390, height: 667 },
  { width: 1440, height: 900 },
  { width: 1440, height: 720 },
];

const PHONE = { width: 390, height: 667 };

async function resize(
  page: Page,
  viewport: { width: number; height: number },
): Promise<void> {
  await page.setViewportSize(viewport);
  await page.evaluate(
    () =>
      new Promise<void>((drawn) => {
        requestAnimationFrame(() => requestAnimationFrame(() => drawn()));
      }),
  );
}

async function expectReachable(page: Page, button: Locator): Promise<void> {
  await expect(button).toBeVisible();
  await expect
    .poll(async () => {
      const box = await button.boundingBox();
      const viewport = page.viewportSize();

      if (!box || !viewport) {
        return "no box";
      }

      const inside =
        box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= viewport.width &&
        box.y + box.height <= viewport.height;

      if (!inside) {
        return `outside: ${JSON.stringify(box)} in ${viewport.width}x${viewport.height}`;
      }

      const onTop = await button.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        const inset = 3;
        const midX = rect.left + rect.width / 2;
        const midY = rect.top + rect.height / 2;
        const points = [
          [midX, midY],
          [midX, rect.top + inset],
          [midX, rect.bottom - inset],
          [rect.left + inset, midY],
          [rect.right - inset, midY],
        ];

        for (const [x = 0, y = 0] of points) {
          const hit = document.elementFromPoint(x, y);

          if (hit === null || (hit !== el && !el.contains(hit))) {
            return `${Math.round(x)},${Math.round(y)} ${hit ? `${hit.tagName} ${hit.className}` : "nothing"}`;
          }
        }

        return null;
      });

      return onTop === null
        ? "reachable"
        : `covered at ${viewport.width}x${viewport.height} by ${onTop}`;
    })
    .toBe("reachable");
  expect(
    await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0),
  ).toBe(0);
}

async function settledBox(button: Locator) {
  let last: Awaited<ReturnType<Locator["boundingBox"]>> | undefined;

  await expect
    .poll(
      async () => {
        const box = await button.boundingBox();
        const same = JSON.stringify(box) === JSON.stringify(last);

        last = box;

        return same;
      },
      { intervals: [1000] },
    )
    .toBe(true);

  return last;
}

function idOf(player: HeldPlayer): string {
  return player.views.at(-1)?.you.id ?? "";
}

test("with ten players, every sheet keeps its button on screen", async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const table = await startHeldGame(browser, NAMES, {
    reducedMotion: "reduce",
    viewport: PHONE,
  });
  const { code, players } = table;

  await table.hostPage.close();
  await confirmAll(table.asTable());
  const first = players[0];
  const view = first ? await currentView(first.held, code) : null;
  const leader = players.find((p) => idOf(p) === view?.leaderId);
  const size = view?.phase?.teamSize;

  if (!view || !leader || !size) {
    throw new Error("No leader to propose");
  }

  const team = [
    leader,
    ...players.filter((p) => p !== leader).slice(-(size - 1)),
  ];
  const lead = await openGamePage(leader, code);

  await expect(lead.locator("main[data-step='team_building']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  const list = lead.getByRole("list", { name: "Team" });

  await expect(list.getByRole("button")).toHaveCount(NAMES.length);

  for (const member of team) {
    await list
      .getByRole("button", { name: new RegExp(`^${member.name}`) })
      .click();
  }

  const propose = lead.getByRole("button", { name: "Propose this team" });

  await expect(propose).toBeEnabled();

  for (const viewport of SIZES) {
    await resize(lead, viewport);
    await expectReachable(lead, propose);
  }

  await resize(lead, { width: 1440, height: 720 });
  await lead.reload();
  await expect(list.locator("[aria-pressed='true']")).toHaveCount(size);
  const panel = lead.locator("[data-step-panel]");

  await expect
    .poll(() => panel.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeGreaterThan(0);
  await expectReachable(lead, propose);
  const before = await settledBox(propose);

  await panel.evaluate((el) => {
    el.scrollTop = 0;
  });
  const area = await panel.boundingBox();

  if (!area) {
    throw new Error("No step panel");
  }

  await lead.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
  await lead.mouse.wheel(0, 600);
  await expect
    .poll(() => panel.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
  expect(await settledBox(propose)).toEqual(before);
  await expectReachable(lead, propose);
  await expect(
    list.getByRole("button", { name: new RegExp(`^${NAMES.at(-1) ?? ""}`) }),
  ).toBeInViewport({ ratio: 1 });

  await resize(lead, PHONE);
  await expectReachable(lead, propose);
  await propose.click();
  await expect(lead.locator("main[data-step='team_vote']")).toBeVisible(
    STAGE_TIMEOUT,
  );

  const voter = players.find((p) => !team.includes(p));

  if (!voter) {
    throw new Error("No one off the team");
  }

  const voting = await openGamePage(voter, code);
  const approve = voting.getByRole("button", { name: "Approve", exact: true });

  await expect(voting.locator("main[data-step='team_vote']")).toBeVisible(
    STAGE_TIMEOUT,
  );

  for (const viewport of SIZES) {
    await resize(voting, viewport);
    await expectReachable(voting, approve);
  }

  await resize(voting, PHONE);
  await approve.click();

  for (const player of players.filter((p) => p !== voter)) {
    const sent = await sendRequest(player.held, code, "game:action", {
      type: "vote",
      vote: "approve",
    });

    expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
  }

  const member = team.at(-1);

  if (!member) {
    throw new Error("No team member");
  }

  const questing = await openGamePage(member, code);
  const show = questing.getByRole("button", { name: "Show my cards" });

  await expect(questing.locator("main[data-step='quest']")).toBeVisible(
    STAGE_TIMEOUT,
  );

  for (const viewport of SIZES) {
    await resize(questing, viewport);
    await expectReachable(questing, show);
  }

  await resize(questing, PHONE);
  await show.focus();
  await questing.keyboard.down("Enter");
  await expectReachable(
    questing,
    questing.getByRole("button", { name: "Success", exact: true }),
  );
  await questing.keyboard.up("Enter");
});
