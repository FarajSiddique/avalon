import { expect, test, type Page } from "@playwright/test";
import { capturer, SOFTWARE_WEBGL, VIEWPORTS } from "./game-capture";
import {
  continueFrom,
  questTableKeeping,
  roleOf,
  round,
  type Phone,
  type Seat,
} from "./quest-table";
import { closePlayers, sendRequest, STAGE_TIMEOUT } from "./room-helpers";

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

      const table = await questTableKeeping(
        browser,
        { viewport, deviceScaleFactor: viewport.width < 600 ? 2 : 1 },
        (seat, all) =>
          seat.role === "assassin" ||
          seat.role === "minion" ||
          seat === all[0] ||
          seat ===
            all.find((s) => s.good && s.role !== "merlin" && s !== all[0]),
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
      const assassin = phoneOf(seats.find((s) => s.role === "assassin"));
      const ally = phoneOf(seats.find((s) => s.role === "minion"));
      const guest = phoneOf(
        phones.find((s) => s.good && s.role !== "merlin" && s !== host),
      );

      let holdBack = false;

      await assassin.scene.routeWebSocket(/\/api\/socket\//, (socket) => {
        const server = socket.connectToServer();

        socket.onMessage((message) => {
          if (!(holdBack && String(message).includes('"assassinate"'))) {
            server.send(message);
          }
        });
      });
      await assassin.scene.reload();
      await expect(assassin.scene.locator("main[data-role-stage]")).toBeVisible(
        STAGE_TIMEOUT,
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

          for (const phone of phones) {
            await continueFrom(phone.scene, "[data-quest-reveal]");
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

      const backToLobby = async () => {
        await round(host.scene)
          .getByRole("button", { name: "Back to lobby" })
          .click();

        for (const phone of phones) {
          await expect(
            phone.scene.locator("[data-stage-host]"),
          ).toHaveAttribute("data-stage", "lobby", STAGE_TIMEOUT);
        }
      };

      await confirmAll();
      await quests(goodTeams());

      for (const phone of phones) {
        await expect(
          phone.scene.locator("main[data-step='assassination']"),
        ).toBeVisible(STAGE_TIMEOUT);
      }

      const hit = assassin.scene;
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

      expect((await now()).phase?.name).toBe("assassination");

      await both(guest.scene, "32-end-assassination-good");
      await both(ally.scene, "33-end-assassination-ally");

      for (const seat of [assassin, ally]) {
        if (seat !== host) {
          phones.splice(phones.indexOf(seat), 1);
          await seat.scene.close();
        }
      }

      await act(assassin, { type: "assassinate", targetId: wrong.id });
      await over(host.scene, "merlin_survived");
      await over(guest.scene, "merlin_survived");
      await both(host.scene, "34-end-merlin-survived-host");
      await both(guest.scene, "35-end-merlin-survived-guest");

      await guest.scene.reload();
      await over(guest.scene, "merlin_survived");
      await both(guest.scene, "36-end-reload");

      await backToLobby();
      await both(host.scene, "37-end-lobby-reset-host");
      await both(guest.scene, "38-end-lobby-reset-guest");

      await playAgain(code, host, seats);
      await confirmAll();
      await quests(goodTeams());
      await act(withRole("assassin"), {
        type: "assassinate",
        targetId: withRole("merlin").id,
      });
      await over(host.scene, "merlin_assassinated");
      await over(guest.scene, "merlin_assassinated");
      await both(host.scene, "39-end-merlin-assassinated-host");
      await both(guest.scene, "40-end-merlin-assassinated-guest");

      await backToLobby();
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
      await over(host.scene, "three_quests_failed");
      await over(guest.scene, "three_quests_failed");
      await both(host.scene, "41-end-three-fails-host");
      await both(guest.scene, "42-end-three-fails-guest");

      await backToLobby();
      await playAgain(code, host, seats);
      await confirmAll();

      for (let count = 0; count < 5; count++) {
        await voteOn(goodTeams()[0] ?? [], "reject");
      }

      await over(host.scene, "five_rejections");
      await over(guest.scene, "five_rejections");
      await both(host.scene, "43-end-five-rejections-host");
      await both(guest.scene, "44-end-five-rejections-guest");

      await host.scene.close();
      await host.held.close();
      const notice = guest.scene.getByTestId("notice");

      await expect(notice).toContainText(/now the host/, { timeout: 120_000 });
      await notice.evaluate((node) => {
        for (const animation of node.getAnimations()) {
          animation.pause();
        }
      });
      await both(guest.scene, "45-end-host-away");
    });
  });
}
