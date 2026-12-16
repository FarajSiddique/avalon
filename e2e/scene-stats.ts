import {
  expect,
  type Browser,
  type BrowserContextOptions,
  type Page,
} from "@playwright/test";
import { z } from "zod";
import type { Tier } from "../src/client/quality-tier";
import type { SceneCounts } from "../src/client/scene-stats";
import { avatarFor } from "../src/shared/avatar";
import { ROLES, type Role } from "../src/shared/roles";
import {
  continueFromAll,
  questTableKeeping,
  roleOf,
  type Phone,
} from "./quest-table";
import {
  onStage,
  sendRequest,
  STAGE_TIMEOUT,
  type HeldPlayer,
} from "./room-helpers";

export const TABLE_NAMES = [
  "Wren",
  "Ansel",
  "Bram",
  "Cora",
  "Dov",
  "Esme",
  "Fitz",
  "Gale",
  "Hugo",
  "Ines",
] as const;

export interface Viewport {
  width: number;
  height: number;
  tier?: Tier;
}

export const NARROW: Viewport = { width: 390, height: 844 };
export const WIDE: Viewport = { width: 1440, height: 900 };
export const NARROW_LOW: Viewport = { ...NARROW, tier: "low" };

export function sceneName(seats: number, viewport: Viewport): string {
  const name = `${seats} seats, ${viewport.width} px`;

  return viewport.tier ? `${name}, ${viewport.tier}` : name;
}

const loadSchema = z.object({ calls: z.number(), triangles: z.number() });

const snapshotSchema = z.object({
  busiest: loadSchema,
  calls: z.number(),
  triangles: z.number(),
  geometries: z.number(),
  textures: z.number(),
  programs: z.number(),
  frames: z.number(),
  dpr: z.number(),
  p50: z.number(),
  p95: z.number(),
  max: z.number(),
});

export type Snapshot = z.infer<typeof snapshotSchema>;

export function countsOf(snapshot: Snapshot): SceneCounts {
  return {
    calls: snapshot.calls,
    triangles: snapshot.triangles,
    geometries: snapshot.geometries,
    textures: snapshot.textures,
    programs: snapshot.programs,
  };
}

export async function readStats(page: Page): Promise<Snapshot | null> {
  const raw = await page
    .locator("[data-stage-host]")
    .getAttribute("data-scene-stats");

  return raw ? snapshotSchema.parse(JSON.parse(raw)) : null;
}

export async function settledCounts(page: Page): Promise<SceneCounts> {
  const host = page.locator("[data-stage-host]");
  let last = "";

  await expect
    .poll(
      async () => {
        const snapshot = await readStats(page);
        const moving = await host.getAttribute("data-moving");
        const now = snapshot ? JSON.stringify(countsOf(snapshot)) : "";
        const same = moving === null && now !== "" && now === last;

        last = now;

        return same;
      },
      { ...STAGE_TIMEOUT, intervals: [1500] },
    )
    .toBe(true);

  const snapshot = await readStats(page);

  if (!snapshot) {
    throw new Error("The scene stats disappeared");
  }

  return countsOf(snapshot);
}

export async function expectNoGameData(page: Page): Promise<void> {
  const text = await page.locator("[data-stats-overlay]").innerText();

  for (const word of [
    ...TABLE_NAMES,
    ...Object.values(ROLES).map((r) => r.name),
  ]) {
    expect(text, "the stats overlay shows game data").not.toContain(word);
  }
}

export async function openStatsPage(
  seat: Omit<Phone, "scene">,
  code: string,
  viewport: Viewport,
  clock = false,
): Promise<Page> {
  const page = await seat.context.newPage();

  if (clock) {
    await page.clock.install();
  }

  await page.setViewportSize({
    width: viewport.width,
    height: viewport.height,
  });
  await page.goto(
    `/room/${code}?stats=1${viewport.tier ? `&tier=${viewport.tier}` : ""}`,
  );
  await onStage(page);

  return page;
}

export async function pinAvatars(
  host: Page,
  players: ReadonlyArray<HeldPlayer>,
): Promise<void> {
  const code = new URL(host.url()).pathname.split("/").at(-1) ?? "";

  for (const player of players) {
    const sent = await sendRequest(player.held, code, "lobby:avatar", {
      avatar: avatarFor(player.name),
    });

    expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
  }
}

export async function statsTable(
  browser: Browser,
  seatCount: number,
  viewports: ReadonlyArray<Viewport>,
  options: BrowserContextOptions = {},
  clock = false,
) {
  const table = await questTableKeeping(browser, options, () => false, {
    names: TABLE_NAMES.slice(0, seatCount),
    beforeStart: pinAvatars,
  });
  const pages: Array<Page> = [];

  for (const [index, viewport] of viewports.entries()) {
    const seat = table.seats[index];

    if (!seat) {
      throw new Error(`No seat ${index}`);
    }

    const scene = await openStatsPage(seat, table.code, viewport, clock);

    table.phones.push(Object.assign(seat, { scene }));
    pages.push(scene);
  }

  const goods = () =>
    table.seats.filter((s) => ROLES[roleOf(s)].alignment === "good");
  const withRole = (role: Role) => table.seats.find((s) => roleOf(s) === role);

  const winQuests = async (count: number) => {
    for (let quest = 0; quest < count; quest += 1) {
      const size = (await table.now()).phase?.teamSize ?? 0;
      const team = goods().slice(0, size);

      await table.voteOn(team, "approve");

      for (const seat of team) {
        await table.act(seat, { type: "play_card", card: "success" });
      }

      await continueFromAll(
        table.phones.map((phone) => phone.scene),
        "[data-quest-reveal]",
      );
    }
  };

  const onStep = async (step: string) => {
    for (const page of pages) {
      await expect(page.locator(`main[data-step='${step}']`)).toBeVisible(
        STAGE_TIMEOUT,
      );
    }
  };

  const name = async (merlin: boolean) => {
    const assassin = withRole("assassin");
    const target = merlin
      ? withRole("merlin")
      : goods().find((s) => roleOf(s) !== "merlin");

    if (!assassin || !target) {
      throw new Error("No Assassin or target");
    }

    await table.act(assassin, { type: "assassinate", targetId: target.id });
  };

  const assassinate = async (merlin: boolean) => {
    await name(merlin);

    for (const page of pages) {
      await expect(page.locator("[data-verdict]")).toBeVisible(STAGE_TIMEOUT);
    }
  };

  const backToLobby = async () => {
    const [host] = table.seats;

    if (!host) {
      throw new Error("No host");
    }

    const reset = await sendRequest(host.held, table.code, "room:reset", null);

    expect(reset.result?.ok, JSON.stringify(reset.result)).toBe(true);

    for (const page of pages) {
      await onStage(page, "lobby");
    }
  };

  const startAgain = async () => {
    const [host, ...guests] = table.seats;

    if (!host) {
      throw new Error("No host");
    }

    for (const seat of guests) {
      const ready = await sendRequest(seat.held, table.code, "lobby:ready", {
        ready: true,
      });

      expect(ready.result?.ok, JSON.stringify(ready.result)).toBe(true);
    }

    const start = await sendRequest(host.held, table.code, "lobby:start", null);

    expect(start.result?.ok, JSON.stringify(start.result)).toBe(true);

    for (const seat of table.seats) {
      await expect.poll(() => seat.views.at(-1)?.stage).toBe("game");
    }
  };

  return {
    ...table,
    pages,
    winQuests,
    onStep,
    name,
    assassinate,
    backToLobby,
    startAgain,
  };
}
