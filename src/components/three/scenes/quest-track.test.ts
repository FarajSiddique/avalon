import { Color, Group, type Object3D } from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Bin } from "../kit";
import type { Palette } from "../palette";
import type { MoonState, TrackPlay } from "../types";
import { QuestTrackView } from "./quest-track";
import { TRACK_TOP } from "./quest-track-layout";

function fakeCanvas() {
  const ctx = new Proxy(
    {},
    {
      get: (_, key) =>
        key === "createImageData"
          ? (w: number, h: number) => ({
              data: new Uint8ClampedArray(w * h * 4),
            })
          : () => undefined,
      set: () => true,
    },
  );

  return { width: 0, height: 0, getContext: () => ctx };
}

beforeAll(() => {
  vi.stubGlobal("document", { createElement: fakeCanvas });
});

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in palette: every token reads as white
const palette = new Proxy({}, { get: () => new Color(1, 1, 1) }) as Palette;

function track(states: ReadonlyArray<MoonState>, rejections = 0): TrackPlay {
  return {
    moons: states.map((state) => ({ state, teamSize: 3, twoFails: false })),
    rejections,
  };
}

const START = track([
  "current",
  "upcoming",
  "upcoming",
  "upcoming",
  "upcoming",
]);
const WON = track(["success", "current", "upcoming", "upcoming", "upcoming"]);

function named(parent: Object3D, name: string): Array<Object3D> {
  const out: Array<Object3D> = [];

  parent.traverse((node) => {
    if (node.name === name) {
      out.push(node);
    }
  });

  return out;
}

function view(lite = false) {
  const parent = new Group();
  const track = new QuestTrackView(
    palette,
    new Bin(),
    parent,
    new Color(1, 1, 1),
    1,
    lite,
  );

  return { track, parent };
}

function run(track: QuestTrackView, seconds: number, held: number | null) {
  for (let t = 0; t < seconds; t += 1 / 60) {
    track.update(1 / 60, 0, held);
  }
}

describe("the quest track", () => {
  it("rises out of the tabletop when the game arrives", () => {
    const { track, parent } = view();

    track.set(START);
    track.update(0.1, 0, null);
    const moon = named(parent, "quest-moon")[0];

    expect(moon?.visible).toBe(true);
    expect(moon?.position.y).toBeLessThan(TRACK_TOP);
    run(track, 2, null);
    expect(moon?.position.y).toBeCloseTo(TRACK_TOP, 6);
  });

  it("is drawn at once, with no rise, when settled", () => {
    const { track, parent } = view();

    track.set(START);
    track.settle(0);

    for (const moon of named(parent, "quest-moon")) {
      expect(moon.visible).toBe(true);
      expect(moon.position.y).toBeCloseTo(TRACK_TOP, 6);
      expect(moon.scale.x).toBeCloseTo(1, 6);
    }
  });

  it("cuts to its end state on the lite tier", () => {
    const { track, parent } = view(true);

    track.set(START);
    track.update(1 / 60, 0, null);

    expect(named(parent, "quest-moon")[4]?.position.y).toBeCloseTo(
      TRACK_TOP,
      6,
    );
  });

  it("keeps a moon's old look while the cards fly into it", () => {
    const { track } = view();

    track.set(START);
    track.settle(0);
    track.set(WON);
    run(track, 0.5, 0);

    expect(track.shown(0)?.state).toBe("current");
    expect(track.shown(1)?.state).toBe("current");
    track.update(1 / 60, 0, null);
    expect(track.shown(0)?.state).toBe("success");
  });

  it("shows the new look at once when settled mid-flight", () => {
    const { track } = view();

    track.set(START);
    track.settle(0);
    track.set(WON);
    track.update(1 / 60, 0, 0);
    track.settle(0);

    expect(track.shown(0)?.state).toBe("success");
  });

  it("fills a stone with an ember and clears it when the count drops", () => {
    const { track, parent } = view();
    const ember = () => named(parent, "rejection-stone")[0]?.children[2];

    track.set(START);
    track.settle(0);
    expect(ember()?.visible).toBe(false);
    track.set(track1(1));
    run(track, 1, null);
    expect(ember()?.visible).toBe(true);
    expect(ember()?.scale.x).toBeCloseTo(1, 6);
    track.set(track1(0));
    run(track, 1, null);
    expect(ember()?.visible).toBe(false);
  });

  it("sinks back into the table when the game ends for the lobby", () => {
    const { track, parent } = view();

    track.set(START);
    track.settle(0);
    track.set(null);
    track.update(0.1, 0, null);
    expect(named(parent, "quest-moon")[4]?.position.y).toBeLessThan(TRACK_TOP);
    run(track, 2, null);

    for (const moon of named(parent, "quest-moon")) {
      expect(moon.visible).toBe(false);
    }
  });
});

function track1(rejections: number): TrackPlay {
  return { ...START, rejections };
}
