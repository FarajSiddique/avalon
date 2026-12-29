import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  assassinationView,
  endingView,
  lobbyAfter,
  type EndingOutcome,
} from "../src/components/table/table-fixtures";
import { menu, menuButton } from "./game-menu";
import {
  continueFromAll,
  expectTurnTitle,
  questTableKeeping,
  roleOf,
  round,
  type Phone,
  type Seat,
} from "./quest-table";
import {
  closePlayers,
  holdClock,
  newPlayer,
  releaseClock,
  sendRequest,
  STAGE_TIMEOUT,
} from "./room-helpers";
import {
  finishTransitions,
  frame,
  mockedRoom,
  startEnding,
  type Frame,
} from "./mock-room";
import { readStats } from "./scene-stats";
import { cut, restore, socketSwitch } from "./socket-switch";

test.afterEach(closePlayers);

async function holdOn(page: Page, name: string, ms: number): Promise<void> {
  const button = round(page).getByRole("button", { name });
  const box = await button.boundingBox();

  if (!box) {
    throw new Error(`No ${name} button`);
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

async function html(part: Locator): Promise<string> {
  return (await part.innerHTML()).replaceAll(/_r_[a-z0-9]+_/g, "_id_");
}

async function sharedDom(page: Page): Promise<Array<string>> {
  const main = page.locator("main[data-step]");

  return [
    await html(main.locator("header h1")),
    await html(main.locator("header [data-turn-line]")),
    await html(round(page)),
    ...(await page
      .locator("[data-tag]")
      .evaluateAll((tags) =>
        tags.map(
          (t) =>
            `${t.getAttribute("data-tag")}:${t.getAttribute("data-status")}`,
        ),
      )),
  ];
}

test("the assassination, both endings and back to the lobby", async ({
  browser,
}) => {
  test.setTimeout(420_000);

  const table = await questTableKeeping(
    browser,
    { viewport: { width: 390, height: 844 } },
    (seat, all) =>
      seat.role === "assassin" ||
      seat.role === "minion" ||
      seat === all.find((s) => s.good && s.role !== "merlin") ||
      seat === all[0],
  );
  const { code, seats, phones, act, now, voteOn, confirmAll } = table;

  const phoneOf = (seat: Seat | undefined): Phone => {
    const phone = phones.find((p) => p === seat);

    if (!phone) {
      throw new Error(`${seat?.name ?? "Nobody"} has no game page`);
    }

    return phone;
  };

  const host = phoneOf(seats[0]);

  const withRole = (role: string) => {
    const seat = seats.find((s) => roleOf(s) === role);

    if (!seat) {
      throw new Error(`Nobody is ${role}`);
    }

    return seat;
  };

  const goods = () =>
    seats.filter((s) => ["merlin", "servant"].includes(roleOf(s)));

  const winThree = async (keepOpen?: Seat) => {
    const [g1, g2, g3] = goods();

    if (!g1 || !g2 || !g3) {
      throw new Error("Three Good players");
    }

    const teams = [
      [g1, g2],
      [g1, g2, g3],
      [g1, g2],
    ];

    for (const [index, team] of teams.entries()) {
      await voteOn(team, "approve");

      const lingering = phones.find((phone) => phone === keepOpen);

      if (lingering && index === teams.length - 1) {
        await holdClock(lingering.scene);
      }

      for (const seat of team) {
        await act(seat, { type: "play_card", card: "success" });
      }

      await continueFromAll(
        phones.flatMap((phone) =>
          phone !== keepOpen || index < teams.length - 1 ? [phone.scene] : [],
        ),
        "[data-quest-reveal]",
      );
    }

    expect((await now()).phase?.name).toBe("assassination");
  };

  await confirmAll();
  await winThree();

  const assassin = phoneOf(withRole("assassin"));
  const ally = phoneOf(withRole("minion"));
  const merlin = withRole("merlin");
  const watcher = phones.find((p) => p.good && roleOf(p) !== "merlin");

  if (!watcher) {
    throw new Error("No Good phone");
  }

  for (const phone of phones) {
    await expect(
      phone.scene.locator("main[data-step='assassination']"),
    ).toBeVisible(STAGE_TIMEOUT);
    await expectTurnTitle(phone.scene, "The Assassin is choosing");
  }

  for (const phone of phones.filter((p) => p !== assassin)) {
    const page = phone.scene;

    await expect(page.locator("main header h1")).toHaveText(
      "The Assassin is choosing",
    );
    await expect(round(page).locator("[data-waiting]")).toHaveText(
      "Waiting for the Assassin.",
    );
    await expect(page.locator("[data-candidates]")).toHaveCount(0);
    await expect(page.locator("[data-status='named']")).toHaveCount(0);
    const text = await page.locator("body").innerText();

    expect(text).not.toContain("Named");
    expect(text).not.toContain(`${assassin.name} (Assassin)`);
    expect(text).not.toContain("Candidates");
  }

  expect(await sharedDom(watcher.scene)).toEqual(await sharedDom(ally.scene));

  const hit = assassin.scene;
  const candidates = round(hit).getByRole("list", { name: "Candidates" });

  await expect(hit.locator("main header h1")).toHaveText("Name Merlin");
  await expect(candidates.getByRole("button")).toHaveCount(3);
  await expect(
    round(hit).getByRole("button", { name: "Choose a player" }),
  ).toBeDisabled();

  const [first, wrong] = goods().filter((s) => s !== merlin);

  if (!first || !wrong) {
    throw new Error("Two Good players who are not Merlin");
  }

  for (const seat of [first, wrong, merlin]) {
    await expect(hit.getByRole("button", { name: seat.name })).toHaveCount(1);
    await expect(hit.locator(`button[data-tag="${seat.id}"]`)).toBeVisible();
  }

  await hit.locator(`button[data-tag="${first.id}"]`).click();
  await expect(
    candidates.getByRole("button", { name: first.name }),
  ).toHaveAttribute("aria-pressed", "true");
  await candidates.getByRole("button", { name: first.name }).click();
  await candidates.getByRole("button", { name: wrong.name }).click();
  await expect(
    candidates.getByRole("button", { name: wrong.name }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    candidates.getByRole("button", { name: first.name }),
  ).toHaveAttribute("aria-pressed", "false");
  await expect(candidates).toContainText("Named");
  await expect(
    hit.locator(`[data-tag="${wrong.id}"] [data-status="named"]`),
  ).toHaveCount(1);

  await expect(watcher.scene.locator("[data-status='named']")).toHaveCount(0);

  const label = `Name ${wrong.name} as Merlin`;

  await holdOn(hit, label, 300);
  expect((await now()).phase?.name).toBe("assassination");

  const nameBox = await round(hit)
    .getByRole("button", { name: label })
    .boundingBox();

  if (!nameBox) {
    throw new Error("No Name button");
  }

  await hit.mouse.move(
    nameBox.x + nameBox.width / 2,
    nameBox.y + nameBox.height / 2,
  );
  await hit.mouse.down();
  await hit.mouse.move(nameBox.x + nameBox.width / 2, nameBox.y - 80, {
    steps: 4,
  });
  await hit.waitForTimeout(1300);
  await hit.mouse.up();
  expect((await now()).phase?.name).toBe("assassination");
  await holdOn(hit, label, 1300);

  for (const phone of phones) {
    const page = phone.scene;
    const verdict = page.locator("[data-verdict]");

    await expect(verdict).toHaveAttribute(
      "data-verdict",
      "good",
      STAGE_TIMEOUT,
    );
    await expect(verdict).toHaveAttribute("data-reason", "merlin_survived");
    await expect(verdict.locator("[data-verdict-line]")).toHaveText(
      `The Assassin named ${wrong.name}. Merlin was ${merlin.name}, and stays hidden.`,
    );
    await expect(page.locator("[data-roles] [data-side]")).toHaveCount(2);
    await expect(page.locator("[data-tag] [data-role]")).toHaveCount(5);
    await expectTurnTitle(page, "Good wins");

    if (phone === host) {
      await expect(
        round(page).getByRole("button", { name: "Back to lobby" }),
      ).toBeVisible();
    } else {
      await expect(round(page).locator("[data-waiting]")).toHaveText(
        `Waiting for ${host.name} to take everyone back to the lobby.`,
      );
      await expect(
        round(page).getByRole("button", { name: "Leave room" }),
      ).toBeVisible();
    }
  }

  await expect(assassin.scene.locator("[data-your-line]")).toHaveText(
    "You were the Assassin. Good wins.",
  );
  await expect(watcher.scene.locator("[data-your-line]")).toHaveText(
    "You were a Loyal Servant of Arthur. Good wins.",
  );

  await watcher.scene.reload();
  await expect(watcher.scene.locator("[data-verdict]")).toHaveAttribute(
    "data-verdict",
    "good",
    STAGE_TIMEOUT,
  );
  await expect(watcher.scene.locator("[data-tag] [data-role]")).toHaveCount(5);
  await expect(
    round(watcher.scene).getByRole("button", { name: /replay/i }),
  ).toHaveCount(0);

  const guest = seats.find((s) => s !== host);

  if (!guest) {
    throw new Error("No guest");
  }

  const refused = await sendRequest(guest.held, code, "room:reset", null);

  expect(refused.result).toMatchObject({
    ok: false,
    error: { code: "NOT_HOST" },
  });

  const order = (await now()).players.map((p) => p.id);

  await watcher.scene.emulateMedia({ reducedMotion: "no-preference" });
  await round(host.scene)
    .getByRole("button", { name: "Back to lobby" })
    .click();
  await expect(watcher.scene.locator("[data-stage-host]")).toHaveAttribute(
    "data-stage",
    "flying",
  );

  for (const phone of phones) {
    await expect(phone.scene.locator("[data-stage-host]")).toHaveAttribute(
      "data-stage",
      "lobby",
      STAGE_TIMEOUT,
    );
  }

  await watcher.scene.emulateMedia({ reducedMotion: "reduce" });

  for (const seat of seats) {
    await expect.poll(() => seat.views.at(-1)?.stage).toBe("lobby");
    const lobby = seat.views.at(-1);

    expect(lobby?.players.map((p) => p.id)).toEqual(order);
    expect(lobby?.players.every((p) => !p.ready)).toBe(true);
  }

  await watcher.context.addInitScript(socketSwitch);
  await watcher.scene.reload();
  await expect(watcher.scene.locator("[data-stage-host]")).toHaveAttribute(
    "data-stage",
    "lobby",
    STAGE_TIMEOUT,
  );

  for (const seat of seats.filter((s) => s !== host)) {
    const ready = await sendRequest(seat.held, code, "lobby:ready", {
      ready: true,
    });

    expect(ready.result?.ok).toBe(true);
  }

  const started = await sendRequest(host.held, code, "lobby:start", null);

  expect(started.result?.ok).toBe(true);

  for (const seat of seats) {
    await expect.poll(() => seat.views.at(-1)?.stage).toBe("game");
  }

  await confirmAll();
  await winThree(watcher);
  await expect(watcher.scene.locator("[data-quest-reveal]")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await cut(watcher.scene);
  await expect(watcher.scene.locator("html")).toHaveAttribute(
    "data-sockets",
    "0",
  );

  const assassin2 = withRole("assassin");
  const merlin2 = withRole("merlin");

  await act(assassin2, { type: "assassinate", targetId: merlin2.id });

  await restore(watcher.scene);
  await expect(watcher.scene.locator("[data-verdict]")).toHaveAttribute(
    "data-reason",
    "merlin_assassinated",
    STAGE_TIMEOUT,
  );
  await expect(watcher.scene.locator("[data-quest-reveal]")).toHaveCount(0);
  await releaseClock(watcher.scene);

  for (const phone of phones) {
    const verdict = phone.scene.locator("[data-verdict]");

    await expect(verdict).toHaveAttribute(
      "data-verdict",
      "evil",
      STAGE_TIMEOUT,
    );
    await expect(verdict).toHaveAttribute("data-reason", "merlin_assassinated");
    await expect(verdict.locator("[data-verdict-line]")).toHaveText(
      `The Assassin named ${merlin2.name}, and ${merlin2.name} was Merlin.`,
    );
    await expectTurnTitle(phone.scene, "Evil wins");
  }

  const fitted = phones[0]?.scene;

  if (!fitted) {
    throw new Error("No phone");
  }

  for (const height of [844, 664]) {
    await fitted.setViewportSize({ width: 390, height });
    await expect.poll(() => endLayout(fitted)).toEqual({ gap: 0 });
  }
});

async function endLayout(page: Page) {
  return page.evaluate(() => {
    const sheet = document.querySelector(".sl-sheet");

    if (!sheet) {
      throw new Error("No .sl-sheet");
    }

    return {
      gap: Math.round(
        window.innerHeight - sheet.getBoundingClientRect().bottom,
      ),
    };
  });
}

const SEEKS = [500, 1000, 1500, 2000];

async function playEnding(
  browser: Parameters<typeof newPlayer>[0],
  outcome: EndingOutcome,
  seeks: ReadonlyArray<number>,
): Promise<Array<Frame>> {
  const { page, context } = await newPlayer(browser, {
    viewport: { width: 390, height: 844 },
    reducedMotion: "no-preference",
  });

  await startEnding(page, outcome);

  const frames: Array<Frame> = [];
  let at = 0;

  for (const seek of seeks) {
    for (; at < seek; at += 100) {
      await finishTransitions(page);
      await page.clock.fastForward(100);
    }

    frames.push(await frame(page, seek));
  }

  await context.close();

  return frames;
}

test("a hit and a miss look, read and sound the same until the strike", async ({
  browser,
}) => {
  test.setTimeout(120_000);

  const hit = await playEnding(browser, "hit", SEEKS);
  const miss = await playEnding(browser, "miss", SEEKS);

  for (const [index, seek] of SEEKS.entries()) {
    expect(hit[index], `the frame at ${seek} ms`).toEqual(miss[index]);
  }

  const parity = hit.map(
    (shown) =>
      `${shown.at} ms: identical (title "${shown.title}", live "${shown.live ?? ""}", cues [${shown.cues ?? ""}])`,
  );

  console.log(["Ending parity, hit against miss:", ...parity].join("\n"));

  const struckHit = await playEnding(browser, "hit", [2300]);
  const struckMiss = await playEnding(browser, "miss", [2300]);

  expect(struckHit[0]?.title).toBe("Evil wins · Avalon");
  expect(struckMiss[0]?.title).toBe("Good wins · Avalon");
  expect(struckHit[0]?.cues).toBe("charm-rise,assassin-strike");
  expect(struckMiss[0]?.cues).toBe("charm-rise,rebound");
});

const STILL_TEMPO = "1000000";
const STRUCK = [2300, 2600, 3000, 3400, 3800, 4200, 4600, 5000, 5600];
const NOISE = 0.02;
const DRIFT = 32;
const CANVAS_ONLY = {
  animations: "allow",
  style:
    "* { visibility: hidden !important; } [data-stage-host] canvas { visibility: visible !important; }",
} as const;
const CONTROL = 3400;

async function pixelsApart(page: Page, a: Buffer, b: Buffer) {
  return page.evaluate(
    async ({ pngs, drift }) => {
      const decoded = await Promise.all(
        pngs.map(async (png) => {
          const blob = await (
            await fetch(`data:image/png;base64,${png}`)
          ).blob();
          const bitmap = await createImageBitmap(blob);
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
          const context = canvas.getContext("2d");

          if (!context) {
            throw new Error("No 2D context");
          }

          context.drawImage(bitmap, 0, 0);

          return context.getImageData(0, 0, bitmap.width, bitmap.height).data;
        }),
      );
      const [first, second] = decoded;

      if (!first || !second || first.length !== second.length) {
        return 1;
      }

      let apart = 0;

      for (let i = 0; i < first.length; i += 4) {
        const channels = [0, 1, 2].map((channel) =>
          Math.abs((first[i + channel] ?? 0) - (second[i + channel] ?? 0)),
        );

        if (Math.max(...channels) > drift) {
          apart += 1;
        }
      }

      return apart / (first.length / 4);
    },
    { pngs: [a.toString("base64"), b.toString("base64")], drift: DRIFT },
  );
}

async function sceneThrough(
  browser: Parameters<typeof newPlayer>[0],
  outcome: EndingOutcome,
) {
  const { page, context } = await newPlayer(browser, {
    viewport: { width: 390, height: 844 },
    reducedMotion: "no-preference",
  });

  await page.addInitScript((tempo) => {
    document.documentElement.style.setProperty("--ambient-tempo", tempo);
  }, STILL_TEMPO);
  await startEnding(page, outcome, false, true);

  const canvas = page.locator("[data-stage-host] canvas");
  const drawn: Array<Buffer> = [];
  let at = 0;
  let shown = (await readStats(page))?.frames ?? 0;

  for (const seek of SEEKS) {
    for (; at < seek; at += 100) {
      await finishTransitions(page);
      await page.clock.fastForward(100);
    }

    const frames = (await readStats(page))?.frames ?? 0;

    expect(frames, `a new frame drawn by ${seek} ms`).toBeGreaterThan(shown);
    shown = frames;
    drawn.push(await canvas.screenshot(CANVAS_ONLY));
  }

  const programs = async () => (await readStats(page))?.programs ?? -1;
  const before = await programs();
  const after: Array<number> = [];
  let struck = drawn[0];

  for (const seek of STRUCK) {
    await page.clock.fastForward(seek - at);
    at = seek;
    after.push(await programs());

    if (seek === CONTROL) {
      struck = await canvas.screenshot(CANVAS_ONLY);
    }
  }

  await context.close();

  return { drawn, struck, before, after };
}

test("the scene draws a hit and a miss the same until the strike and compiles nothing at it", async ({
  browser,
}) => {
  test.setTimeout(120_000);

  const hit = await sceneThrough(browser, "hit");
  const miss = await sceneThrough(browser, "miss");
  const { page } = await newPlayer(browser, {});

  for (const [index, seek] of SEEKS.entries()) {
    const [a, b] = [hit.drawn[index], miss.drawn[index]];

    if (!a || !b) {
      throw new Error(`No canvas at ${seek} ms`);
    }

    expect(
      await pixelsApart(page, a, b),
      `the share of canvas pixels apart at ${seek} ms`,
    ).toBeLessThan(NOISE);
  }

  if (!hit.struck || !miss.struck) {
    throw new Error(`No canvas at ${CONTROL} ms`);
  }

  expect(
    await pixelsApart(page, hit.struck, miss.struck),
    `the share of canvas pixels apart at ${CONTROL} ms`,
  ).toBeGreaterThan(NOISE * 5);

  for (const { before, after } of [hit, miss]) {
    expect(before).toBeGreaterThan(0);
    expect(after).toEqual(after.map(() => before));
  }
});

const SKIPS = {
  "the Skip button": async (page: Page) => {
    await round(page).getByRole("button", { name: "Skip" }).focus();
    await page.keyboard.press("Enter");
  },
  Escape: (page: Page) => page.keyboard.press("Escape"),
  "a tap on the table": (page: Page) => page.mouse.click(195, 300),
};

for (const [way, skip] of Object.entries(SKIPS)) {
  test(`the host waits for their own ending and ends it with ${way}, with no replay`, async ({
    browser,
  }) => {
    const { page } = await newPlayer(browser, {
      viewport: { width: 390, height: 844 },
      reducedMotion: "no-preference",
    });

    await startEnding(page, "miss", true);

    const shell = round(page);
    const lobby = shell.getByRole("button", { name: "Back to lobby" });
    const leave = shell.getByRole("button", { name: "Leave room" });
    const skipButton = shell.getByRole("button", { name: "Skip" });

    await expect(skipButton).toBeVisible(STAGE_TIMEOUT);
    await expect(page.locator("header [data-turn-line]")).toHaveText(
      "You name Tobias.",
    );
    await expect(lobby).toHaveCount(0);
    await expect(leave).toHaveCount(0);

    const box = await skipButton.boundingBox();

    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

    await skip(page);
    await expect(lobby).toBeVisible();
    await expect(leave).toBeVisible();
    await expect(page.locator("[data-verdict]")).toHaveAttribute(
      "data-verdict",
      "good",
    );
    await expect(skipButton).toHaveCount(0);
    await expect(shell.getByRole("button", { name: /replay/i })).toHaveCount(0);
  });
}

test("Escape closes an open menu first and skips the ending on the next press", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    viewport: { width: 390, height: 844 },
    reducedMotion: "no-preference",
  });

  await startEnding(page, "miss", true);

  const shell = round(page);
  const skipButton = shell.getByRole("button", { name: "Skip" });

  await expect(skipButton).toBeVisible(STAGE_TIMEOUT);
  await menuButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(menu(page)).toBeVisible();
  await page.locator(":focus").evaluate((focused: HTMLElement) => {
    focused.blur();
  });
  await expect(page.locator("body")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  await expect(menuButton(page)).toBeFocused();
  await expect(skipButton).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    shell.getByRole("button", { name: "Back to lobby" }),
  ).toBeVisible();
  await expect(skipButton).toHaveCount(0);
});

test("a phone still playing finishes its ending before it flies to the lobby", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    viewport: { width: 390, height: 844 },
    reducedMotion: "no-preference",
  });
  const room = await startEnding(page, "hit");

  await page.clock.fastForward(1000);

  room.send(lobbyAfter());
  await page.clock.fastForward(500);
  await expect(page.locator("main[data-step='game_over']")).toBeVisible();

  await page.clock.fastForward(2600);
  await expect(page.locator("[data-verdict]")).toHaveAttribute(
    "data-verdict",
    "evil",
  );
  await page.clock.fastForward(1500);
  await expect(page.locator("main[data-step='game_over']")).toHaveCount(
    0,
    STAGE_TIMEOUT,
  );
});

test("under reduced motion the ending lands on its end state at once", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    viewport: { width: 390, height: 844 },
  });
  const room = await mockedRoom(page, assassinationView(true));

  await expect(page.locator("main[data-step='assassination']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  room.send(endingView("hit", true));

  const shell = round(page);

  await expect(page.locator("[data-verdict]")).toHaveAttribute(
    "data-verdict",
    "evil",
    STAGE_TIMEOUT,
  );
  await expect(page.locator("[data-roles] [data-side]")).toHaveCount(2);
  await expect(shell.getByRole("button", { name: "Skip" })).toHaveCount(0);
  await expect(shell.getByRole("button", { name: /replay/i })).toHaveCount(0);
  await expect(
    shell.getByRole("button", { name: "Back to lobby" }),
  ).toBeVisible();
});
