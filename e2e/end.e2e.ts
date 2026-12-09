import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  continueFrom,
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
  sendRequest,
  STAGE_TIMEOUT,
} from "./room-helpers";
import { cut, restore, socketSwitch } from "./socket-switch";
import { ENDING_TIMELINE } from "../src/components/table/timelines";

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

interface Edges {
  coral: Array<string>;
  good: number;
}

async function edges(page: Page): Promise<Edges> {
  return page.evaluate(() => {
    const probe = document.createElement("div");

    probe.style.border = "1px solid";
    probe.style.borderColor =
      "color-mix(in srgb, var(--evil) 75%, var(--line))";
    document.body.insertAdjacentElement("beforeend", probe);
    const coral = getComputedStyle(probe).borderTopColor;

    probe.remove();
    const tags = [...document.querySelectorAll<HTMLElement>("[data-tag]")];
    const isCoral = (tag: HTMLElement) =>
      getComputedStyle(tag).borderTopColor === coral;

    return {
      coral: tags
        .flatMap((tag) =>
          isCoral(tag) ? [tag.getAttribute("data-tag") ?? ""] : [],
        )
        .sort(),
      good: tags.filter(
        (tag) => isCoral(tag) && tag.querySelector("[data-role='good']"),
      ).length,
    };
  });
}

async function evilTagIds(page: Page): Promise<Array<string>> {
  return (
    await page
      .locator("[data-tag]:has([data-role='evil'])")
      .evaluateAll((tags) => tags.map((t) => t.getAttribute("data-tag") ?? ""))
  ).sort();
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

      for (const seat of team) {
        await act(seat, { type: "play_card", card: "success" });
      }

      for (const phone of phones) {
        if (phone !== keepOpen || index < teams.length - 1) {
          await continueFrom(phone.scene, "[data-quest-reveal]");
        }
      }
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
  await watcher.scene.emulateMedia({ reducedMotion: "no-preference" });
  await watcher.scene.clock.install();
  await holdClock(watcher.scene);
  await holdOn(hit, label, 1300);

  const early = watcher.scene.locator("[data-verdict]");

  await expect(early).toHaveAttribute("data-verdict", "pending", STAGE_TIMEOUT);
  await watcher.scene.clock.fastForward(
    ENDING_TIMELINE.strike.after + ENDING_TIMELINE.good.verdict + 20,
  );
  await expect(early).toHaveAttribute("data-verdict", "good");
  await expect(watcher.scene.locator("[data-tag] [data-role]")).toHaveCount(0);
  expect((await edges(watcher.scene)).coral).toEqual([]);
  await watcher.scene.clock.fastForward(ENDING_TIMELINE.roles + 400);
  await expect(watcher.scene.locator("[data-tag] [data-role]")).toHaveCount(5);
  await expect
    .poll(async () => (await edges(watcher.scene)).coral)
    .toEqual([withRole("assassin").id, withRole("minion").id].sort());
  await watcher.scene.clock.resume();
  await expect(watcher.scene.locator("[data-stage-host]")).toHaveAttribute(
    "data-strike",
    "neutral",
    STAGE_TIMEOUT,
  );
  await watcher.scene.emulateMedia({ reducedMotion: "reduce" });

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
    const shown = await edges(page);

    expect(shown.coral).toEqual(await evilTagIds(page));
    expect(shown.coral).toHaveLength(2);
    expect(shown.good).toBe(0);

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

  for (const phone of phones) {
    expect((await edges(phone.scene)).coral).toEqual([]);
  }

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

  const moving = phones.find((phone) => phone !== watcher)?.scene;

  if (!moving) {
    throw new Error("No second phone");
  }

  await moving.emulateMedia({ reducedMotion: "no-preference" });
  await recordStrikes(moving);
  await recordStrikes(watcher.scene);
  await act(assassin2, { type: "assassinate", targetId: merlin2.id });

  await restore(watcher.scene);
  await expect(watcher.scene.locator("[data-verdict]")).toHaveAttribute(
    "data-reason",
    "merlin_assassinated",
    STAGE_TIMEOUT,
  );
  await expect(watcher.scene.locator("[data-quest-reveal]")).toHaveCount(0);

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
    await expect(phone.scene.locator("[data-tag] [data-role]")).toHaveCount(5);
    await expect
      .poll(async () => (await edges(phone.scene)).coral)
      .toEqual([withRole("assassin").id, withRole("minion").id].sort());
    const shown = await edges(phone.scene);

    expect(shown.coral).toEqual(await evilTagIds(phone.scene));
    expect(shown.good).toBe(0);
  }

  for (const page of [moving, watcher.scene]) {
    await expect(page.locator("[data-stage-host]")).toHaveAttribute(
      "data-strike",
      "neutral",
    );
  }

  expect(await strikes(moving)).toEqual(["fail", "fading", "neutral"]);
  expect(await strikes(watcher.scene)).not.toContain("fading");
});

async function recordStrikes(page: Page) {
  await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>("[data-stage-host]");

    if (!host) {
      throw new Error("No stage host");
    }

    document.body.dataset.strikes = host.dataset.strike ?? "";
    new MutationObserver(() => {
      const seen =
        document.body.dataset.strikes?.split(" ").filter(Boolean) ?? [];
      const now = host.dataset.strike;

      if (now && seen.at(-1) !== now) {
        document.body.dataset.strikes = [...seen, now].join(" ");
      }
    }).observe(host, { attributeFilter: ["data-strike"] });
  });
}

async function strikes(page: Page): Promise<Array<string>> {
  const seen = await page.locator("body").getAttribute("data-strikes");

  return (seen ?? "").split(" ").filter(Boolean);
}
