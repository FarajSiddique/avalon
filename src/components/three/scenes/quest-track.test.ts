import {
  Color,
  Group,
  type InstancedMesh,
  Matrix4,
  type Object3D,
  Vector3,
} from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { basicMaterial, isMesh } from "../guards";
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

function drawn(parent: Object3D): Array<string> {
  const out: Array<string> = [];

  parent.traverseVisible((node) => {
    if (isMesh(node)) {
      out.push(node.name || node.parent?.name || "mesh");
    }
  });

  return out;
}

function isInstanced(node: Object3D): node is InstancedMesh {
  return "isInstancedMesh" in node && node.isInstancedMesh === true;
}

function ember(parent: Object3D, index: number) {
  const embers = named(parent, "rejection-embers")[0];

  if (!embers || !isInstanced(embers)) {
    throw new Error("No ember mesh");
  }

  const matrix = new Matrix4();

  embers.getMatrixAt(index, matrix);

  return {
    visible: embers.visible,
    scale: new Vector3().setFromMatrixScale(matrix).x,
  };
}

function faceMap(parent: Object3D, index: number) {
  const face = named(parent, "quest-moon")[index]?.children[0];

  if (!face || !isMesh(face)) {
    throw new Error("No moon face");
  }

  return basicMaterial(face).map;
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
    expect(track.shown(1)?.state).toBe("upcoming");
    track.update(1 / 60, 0, null);
    expect(track.shown(0)?.state).toBe("success");
    expect(track.shown(1)?.state).toBe("current");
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

    track.set(START);
    track.settle(0);
    expect(ember(parent, 0).visible).toBe(false);
    track.set(track1(1));
    run(track, 1, null);
    expect(ember(parent, 0)).toEqual({ visible: true, scale: 1 });
    expect(ember(parent, 1).scale).toBe(0);
    track.set(track1(0));
    run(track, 1, null);
    expect(ember(parent, 0).visible).toBe(false);
  });

  it("rings the fifth stone at four rejections and clears it after", () => {
    const { track, parent } = view();
    const ringed = () => named(parent, "rejection-warnings")[0]?.visible;

    track.set(track1(4));
    track.settle(0);
    expect(ringed()).toBe(true);
    track.set(track1(0));
    run(track, 1, null);
    expect(ringed()).toBe(false);
  });

  it("draws five moon faces, one halo batch and one stone batch at the start", () => {
    const { track, parent } = view();

    track.set(START);
    track.settle(0);

    expect(drawn(parent).toSorted()).toEqual([
      "quest-moon",
      "quest-moon",
      "quest-moon",
      "quest-moon",
      "quest-moon",
      "quest-moon-halos",
      "rejection-stones",
    ]);
  });

  it("draws nothing once it has sunk", () => {
    const { track, parent } = view();

    track.set(START);
    track.settle(0);
    track.set(null);
    track.settle(0);

    expect(drawn(parent)).toEqual([]);
  });

  it("puts the double rim of a two-fail quest on its own face", () => {
    const { track, parent } = view();
    const twoFails: TrackPlay = {
      moons: START.moons.map((moon, i) => ({ ...moon, twoFails: i === 3 })),
      rejections: 0,
    };

    track.set(twoFails);
    track.settle(0);

    expect(faceMap(parent, 3)).not.toBe(faceMap(parent, 2));
    expect(faceMap(parent, 2)).toBe(faceMap(parent, 1));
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
