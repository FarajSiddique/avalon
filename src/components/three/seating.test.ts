import {
  Color,
  type EventDispatcher,
  Group,
  LinearFilter,
  type Mesh,
  type Object3D,
  Raycaster,
  Vector3,
} from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_AVATAR, type Avatar } from "@/shared/avatar";
import { hop, dissolve, type FigureMotion } from "./avatar";
import { isBasicMaterial, isMesh } from "./guards";
import { Bin } from "./kit";
import type { Palette } from "./palette";
import { defaults } from "./scene-settings";
import { clearing } from "./scenes/star-table-world";
import { HEAD, Seating } from "./seating";
import type { TablePlayer } from "./types";

function fakeCanvas() {
  const ctx = new Proxy(
    {},
    {
      get: () => () => undefined,
      set: () => true,
    },
  );

  return { width: 0, height: 0, getContext: () => ctx };
}

beforeAll(() => {
  vi.stubGlobal("document", { createElement: fakeCanvas });
  vi.stubGlobal(
    "Path2D",
    class {
      constructor() {
        return new Proxy(this, { get: () => () => undefined });
      }
    },
  );
});

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in palette: every token reads as one colour
const palette = new Proxy(
  {},
  { get: () => new Color(0.5, 0.4, 0.3) },
) as Palette;

const ANGLES = Array.from({ length: 10 }, (_, i) => (i / 10) * Math.PI * 2);

function player(id: string, avatar: Partial<Avatar> = {}): TablePlayer {
  return {
    id,
    name: id,
    avatar: { ...DEFAULT_AVATAR, ...avatar },
    isHost: id === "a",
    isYou: id === "a",
    connected: true,
    ready: false,
  };
}

function table(...players: Array<TablePlayer>) {
  const parent = new Group();
  const seating = new Seating(palette, new Bin(), parent, ANGLES, 0);

  seating.set(players);
  seating.settle();

  return { parent, seating };
}

function figureOf(seating: Seating, id: string) {
  const found = seating.standing().find((s) => s.id === id);

  if (!found) {
    throw new Error(`No figure for ${id}`);
  }

  return found.figure;
}

function headOf(seating: Seating, id: string): Object3D {
  const head = figureOf(seating, id).group.children[1];

  if (!head) {
    throw new Error(`No head for ${id}`);
  }

  return head;
}

function shadows(parent: Group): Array<Mesh> {
  return parent.children.filter(
    (node): node is Mesh =>
      isMesh(node) &&
      node.renderOrder === -1 &&
      Math.abs(node.rotation.x + Math.PI / 2) < 1e-6,
  );
}

function snapshot(node: Object3D): string {
  return JSON.stringify([
    node.position.toArray(),
    node.rotation.toArray(),
    node.scale.toArray(),
  ]);
}

describe("seating", () => {
  it("holds every figure still when idle movement is zero", () => {
    const { seating } = table(player("a"), player("b"));

    seating.settings = { ...defaults, sway: 0 };
    seating.update(0, 1);
    const body = snapshot(figureOf(seating, "b").group);
    const head = snapshot(headOf(seating, "b"));

    for (const time of [2.3, 7.1, 40]) {
      seating.update(0, time);
      expect(snapshot(figureOf(seating, "b").group)).toBe(body);
      expect(snapshot(headOf(seating, "b"))).toBe(head);
    }

    expect(Math.abs(headOf(seating, "b").rotation.y)).toBe(0);
  });

  it("turns the head on its own when idle movement is on", () => {
    const { seating } = table(player("a"));

    seating.settings = { ...defaults, sway: 2 };
    const turns = [0.4, 1.9, 3.3].map((time) => {
      seating.update(0, time);

      return headOf(seating, "a").rotation.y;
    });

    expect(new Set(turns).size).toBe(3);
    expect(Math.max(...turns.map(Math.abs))).toBeLessThanOrEqual(0.24);
  });

  it("sizes every head from the scene settings, about the neckline", () => {
    const { seating } = table(player("a"), player("b"));

    for (const head of [0.85, 1.05]) {
      seating.settings = { ...defaults, head };
      seating.update(0, 0);

      for (const id of ["a", "b"]) {
        expect(headOf(seating, id).scale.x).toBe(head);
        expect(headOf(seating, id).position.y).toBeCloseTo(1.2 * (1 - head));
      }
    }
  });

  it("keeps the head anchor at the same height whatever the head size", () => {
    const { seating } = table(player("a"));
    const heights = [0.85, 1, 1.05].map((head) => {
      seating.settings = { ...defaults, head, sway: 0 };
      seating.update(0, 0);

      return seating.anchors().get("a")?.y;
    });

    expect(heights).toEqual([HEAD, HEAD, HEAD]);
  });

  it("grounds each seated figure with one contact shadow", () => {
    const { parent } = table(player("a"), player("b"));
    const all = shadows(parent);

    expect(all).toHaveLength(ANGLES.length);
    expect(all.filter((s) => s.visible)).toHaveLength(2);

    for (const s of all.filter((one) => one.visible)) {
      expect(s.scale.x).toBeCloseTo(1);
    }
  });

  it("smooths the shadow's falloff instead of stepping it", () => {
    const { parent } = table(player("a"));
    const [shadow] = shadows(parent);
    const material = shadow?.material;
    const map =
      material && !Array.isArray(material) && isBasicMaterial(material)
        ? material.map
        : null;

    expect(map?.magFilter).toBe(LinearFilter);
    expect(map?.minFilter).toBe(LinearFilter);
  });

  it("lays every shadow above the clearing it falls on", () => {
    const ground = clearing(new Bin(), palette);
    const ray = new Raycaster();
    const down = new Vector3(0, -1, 0);
    const rings = [ANGLES, ANGLES.map((a) => a + Math.PI / ANGLES.length)];

    ground.updateMatrixWorld();

    for (const angles of rings) {
      const parent = new Group();

      new Seating(palette, new Bin(), parent, angles, 0);

      for (const shadow of shadows(parent)) {
        for (let u = -2; u <= 2; u++) {
          for (let v = -2; v <= 2; v++) {
            const x = shadow.position.x + u * 0.3;
            const z = shadow.position.z + v * 0.3;

            ray.set(new Vector3(x, 10, z), down);
            const [hit] = ray.intersectObject(ground);

            expect(hit?.point.y).toBeLessThan(shadow.position.y);
          }
        }
      }
    }
  });

  it("grows the shadow with the arrival and drops it on removal", () => {
    const parent = new Group();
    const seating = new Seating(palette, new Bin(), parent, ANGLES, 0);

    seating.set([player("a")]);
    seating.update(0.3, 0);
    const [rising] = shadows(parent).filter((s) => s.visible);

    expect(rising?.scale.x).toBeGreaterThan(0);
    expect(rising?.scale.x).toBeLessThan(1);

    seating.settle();
    seating.set([]);
    seating.update(5, 1);
    expect(shadows(parent).filter((s) => s.visible)).toEqual([]);
  });

  it("lets ending motion lift the figure and shrink its shadow", () => {
    const { parent, seating } = table(player("a"));
    let move: FigureMotion | null = null;

    seating.motion = () => move;
    seating.settings = { ...defaults, sway: 0 };
    seating.update(0, 0);
    const grounded = figureOf(seating, "a").group.position.y;
    const [shadow] = shadows(parent).filter((s) => s.visible);

    move = hop(0.25);
    seating.update(0, 0);
    expect(figureOf(seating, "a").group.position.y).toBeCloseTo(
      grounded + move.lift,
    );
    expect(shadow?.scale.x).toBeLessThan(1);

    move = dissolve(1);
    seating.update(0, 0);
    expect(shadow?.visible).toBe(false);
  });

  it("frees the old figure every time a look changes", () => {
    const { parent, seating } = table(player("a"), player("b"));

    const meshCount = () => {
      let n = 0;

      parent.traverse((node) => {
        n += isMesh(node) ? 1 : 0;
      });

      return n;
    };

    const steady = meshCount();
    const looks: Array<Partial<Avatar>> = [
      { headwear: "wizard", cloak: "white" },
      { headwear: "cap", body: "male" },
      { headwear: "circlet", body: "female" },
      { headwear: "wizard", cloak: "white" },
    ];
    const made = new Set<EventDispatcher<{ dispose: object }>>();
    const freed = new Set<EventDispatcher<{ dispose: object }>>();

    for (const look of looks) {
      const old = figureOf(seating, "a").group;

      old.traverse((node) => {
        if (isMesh(node)) {
          for (const owned of [node.geometry, node.material].flat()) {
            made.add(owned);
            owned.addEventListener("dispose", () => freed.add(owned));
          }
        }
      });
      seating.set([player("a", look), player("b")]);
      expect(old.parent).toBeNull();
    }

    seating.set([player("a"), player("b")]);
    expect(made.size).toBeGreaterThan(0);
    expect(freed).toEqual(made);
    expect(meshCount()).toBe(steady);
  });
});
