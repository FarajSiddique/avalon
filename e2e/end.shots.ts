import { expect, test, type Page } from "@playwright/test";
import { capturer, SOFTWARE_WEBGL, VIEWPORTS } from "./game-capture";
import { questTableKeeping, roleOf, round, type Seat } from "./quest-table";
import {
  closePlayers,
  openGamePage,
  sendRequest,
  STAGE_TIMEOUT,
} from "./room-helpers";

test.use(SOFTWARE_WEBGL);

test.afterEach(closePlayers);

test.describe.configure({ mode: "serial" });

async function playAgain(code: string, host: Seat, seats: Array<Seat>) {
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
}

async function over(page: Page, reason: string): Promise<void> {
  const verdict = page.locator("[data-verdict]");

  await expect(verdict).toHaveAttribute("data-reason", reason, STAGE_TIMEOUT);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            done();
          });
        });
      }),
  );
  await expect(verdict).toHaveAttribute("data-motion", "still", STAGE_TIMEOUT);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("[data-roles] [data-side]")).toHaveCount(2);
  await expect(page.locator("[data-tag] [data-role]")).toHaveCount(5);
}

for (const viewport of VIEWPORTS) {
  test.describe(`end ${viewport.width}`, { tag: "@4c-end" }, () => {
    test("4c", async ({ browser }) => {
      test.setTimeout(600_000);

      const full = capturer(viewport.width, false);
      const still = capturer(viewport.width, true);

      const both = async (page: Page, name: string) => {
        await still(page, name);
        await full(page, name);
      };

      const { code, seats, act, now, voteOn, confirmAll } =
        await questTableKeeping(
          browser,
          { viewport, deviceScaleFactor: viewport.width < 600 ? 2 : 1 },
          () => false,
        );

      const withRole = (role: string) => {
        const seat = seats.find((s) => roleOf(s) === role);

        if (!seat) {
          throw new Error(`Nobody is ${role}`);
        }

        return seat;
      };

      const goods = () =>
        seats.filter((s) => ["merlin", "servant"].includes(roleOf(s)));

      const [host] = seats;
      const guest = seats.find(
        (s) => s.good && s.role !== "merlin" && s !== host,
      );

      if (!host || !guest) {
        throw new Error("A host and a Good guest");
      }

      const open = async (seat: Seat, step: string) => {
        const page = await openGamePage(seat, code);

        await expect(page.locator(`main[data-step='${step}']`)).toBeVisible(
          STAGE_TIMEOUT,
        );

        return page;
      };

      const quests = async (teams: Array<Array<Seat>>) => {
        for (const team of teams) {
          await voteOn(team, "approve");

          for (const seat of team) {
            const evil = ["assassin", "minion"].includes(roleOf(seat));

            await act(seat, {
              type: "play_card",
              card: evil ? "fail" : "success",
            });
          }
        }
      };

      const goodTeams = () => {
        const [g1, g2, g3] = goods();

        if (!g1 || !g2 || !g3) {
          throw new Error("Three Good players");
        }

        return [
          [g1, g2],
          [g1, g2, g3],
          [g1, g2],
        ];
      };

      const reset = async () => {
        const sent = await sendRequest(host.held, code, "room:reset", null);

        expect(sent.result?.ok).toBe(true);

        for (const seat of seats) {
          await expect.poll(() => seat.views.at(-1)?.stage).toBe("lobby");
        }
      };

      const ending = async (reason: string, first: string, second: string) => {
        await expect
          .poll(async () => (await now()).phase?.name, STAGE_TIMEOUT)
          .toBe("game_over");

        for (const [seat, name] of [
          [host, first],
          [guest, second],
        ] as const) {
          const page = await open(seat, "game_over");

          await over(page, reason);
          await both(page, name);

          if (seat === host) {
            await page.close();
          } else {
            return page;
          }
        }

        throw new Error("No guest page");
      };

      await confirmAll();
      await quests(goodTeams());
      await expect
        .poll(async () => (await now()).phase?.name, STAGE_TIMEOUT)
        .toBe("assassination");

      const killer = withRole("assassin");
      const hit = await killer.context.newPage();
      let holdBack = false;

      await hit.routeWebSocket(/\/api\/socket\//, (socket) => {
        const server = socket.connectToServer();

        socket.onMessage((message) => {
          if (!(holdBack && String(message).includes('"assassinate"'))) {
            server.send(message);
          }
        });
      });
      await hit.goto(`/room/${code}`);
      await expect(hit.locator("main[data-step='assassination']")).toBeVisible(
        STAGE_TIMEOUT,
      );

      const candidates = round(hit).getByRole("list", { name: "Candidates" });
      const merlin = withRole("merlin");
      const wrong = goods().find((s) => s !== merlin);

      if (!wrong) {
        throw new Error("A Good player who is not Merlin");
      }

      await expect(candidates.getByRole("button")).toHaveCount(3);
      await both(hit, "29-end-assassin-role-none");

      await candidates.getByRole("button", { name: wrong.name }).click();
      await expect(
        candidates.getByRole("button", { name: wrong.name }),
      ).toHaveAttribute("aria-pressed", "true");
      await both(hit, "30-end-assassin-role-picked");

      const name = round(hit).getByRole("button", {
        name: `Name ${wrong.name} as Merlin`,
      });
      const box = await name.boundingBox();

      if (!box) {
        throw new Error("No Name button");
      }

      holdBack = true;

      for (const capture of [still, full]) {
        if (capture === full) {
          await hit.emulateMedia({ reducedMotion: "no-preference" });
          await hit.waitForTimeout(1200);
        }

        await hit.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await hit.mouse.down();
        await hit.waitForTimeout(400);
        await capture(hit, "31-end-assassin-role-hold", async () => {});
        await hit.mouse.up();
        await expect(name).toBeVisible(STAGE_TIMEOUT);
        await expect(name).not.toHaveAttribute("data-holding");
      }

      holdBack = false;
      await hit.close();

      expect((await now()).phase?.name).toBe("assassination");

      const guestPage = await open(guest, "assassination");

      await both(guestPage, "32-end-assassination-good");

      const allyPage = await open(withRole("minion"), "assassination");

      await both(allyPage, "33-end-assassination-ally");
      await allyPage.close();

      const hostPage = await open(host, "assassination");

      await act(killer, { type: "assassinate", targetId: wrong.id });
      await over(hostPage, "merlin_survived");
      await over(guestPage, "merlin_survived");
      await both(hostPage, "34-end-merlin-survived-host");
      await both(guestPage, "35-end-merlin-survived-guest");

      await guestPage.reload();
      await over(guestPage, "merlin_survived");
      await both(guestPage, "36-end-reload");

      await round(hostPage)
        .getByRole("button", { name: "Back to lobby" })
        .click();

      for (const page of [hostPage, guestPage]) {
        await expect(page.locator("[data-stage-host]")).toHaveAttribute(
          "data-stage",
          "lobby",
          STAGE_TIMEOUT,
        );
      }

      await both(hostPage, "37-end-lobby-reset-host");
      await both(guestPage, "38-end-lobby-reset-guest");
      await hostPage.close();
      await guestPage.close();

      await playAgain(code, host, seats);
      await confirmAll();
      await quests(goodTeams());
      await act(withRole("assassin"), {
        type: "assassinate",
        targetId: withRole("merlin").id,
      });
      await (
        await ending(
          "merlin_assassinated",
          "39-end-merlin-assassinated-host",
          "40-end-merlin-assassinated-guest",
        )
      ).close();

      await reset();
      await playAgain(code, host, seats);
      await confirmAll();
      const evil = withRole("assassin");
      const [g1, g2] = goods();

      if (!g1 || !g2) {
        throw new Error("Two Good players");
      }

      await quests([
        [evil, g1],
        [evil, g1, g2],
        [evil, g1],
      ]);
      await (
        await ending(
          "three_quests_failed",
          "41-end-three-fails-host",
          "42-end-three-fails-guest",
        )
      ).close();

      await reset();
      await playAgain(code, host, seats);
      await confirmAll();

      for (let count = 0; count < 5; count++) {
        await voteOn(goodTeams()[0] ?? [], "reject");
      }

      const watcher = await ending(
        "five_rejections",
        "43-end-five-rejections-host",
        "44-end-five-rejections-guest",
      );

      await host.held.close();
      const notice = watcher.getByTestId("notice");

      await expect(notice).toContainText(/now the host/, { timeout: 120_000 });
      await notice.evaluate((node) => {
        for (const animation of node.getAnimations()) {
          animation.pause();
        }
      });
      await both(watcher, "45-end-host-away");
    });
  });
}
