import {
  Box3,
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
import { BODIES, DEFAULT_AVATAR, type Avatar } from "@/shared/avatar";
import { hop, dissolve, type FigureMotion } from "./avatar";
import { isBasicMaterial, isMesh } from "./guards";
import { Bin } from "./kit";
import type { Palette } from "./palette";
import { defaults } from "./scene-settings";
import { groundY, PLAY_RADIUS, vale } from "./scenes/vale";
import { HEAD, SHADOW_SIZE, Seating, STAND } from "./seating";
import type { TablePlayer } from "./types";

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
const SEAT_RINGS = [ANGLES, ANGLES.map((a) => a + Math.PI / ANGLES.length)];

function valeGround(lite: boolean): Mesh {
  const land = vale(new Bin(), palette, lite);
  const ground = land.getObjectByName("clearing");

  if (!ground || !isMesh(ground)) {
    throw new Error("The Vale has no clearing");
  }

  land.updateMatrixWorld(true);

  return ground;
}

const ray = new Raycaster();
const DOWN = new Vector3(0, -1, 0);

function groundAt(ground: Mesh, x: number, z: number): number {
  ray.set(new Vector3(x, 10, z), DOWN);
  const [hit] = ray.intersectObject(ground);

  if (!hit) {
    throw new Error(`No ground at ${x}, ${z}`);
  }

  return hit.point.y;
}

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

const lowest = new Box3();

function expectBootsOnGround(
  seating: Seating,
  grounds: ReadonlyArray<Mesh>,
): void {
  for (const { figure: made, at } of seating.standing()) {
    made.group.updateMatrixWorld(true);
    const sole = lowest.setFromObject(made.group, true).min.y;

    expect(Math.abs(sole - groundY(at.x, at.z))).toBeLessThan(1e-3);

    for (const ground of grounds) {
      expect(Math.abs(sole - groundAt(ground, at.x, at.z))).toBeLessThan(2e-3);
    }
  }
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

  it("lays every shadow just above the Vale's ground, at every seat", () => {
    for (const ground of [valeGround(false), valeGround(true)]) {
      for (const angles of SEAT_RINGS) {
        const parent = new Group();

        new Seating(palette, new Bin(), parent, angles, 0);

        for (const shadow of shadows(parent)) {
          const { x, z } = shadow.position;

          expect(shadow.position.y).toBeCloseTo(groundY(x, z) + 0.02, 6);
          expect(shadow.position.y - groundAt(ground, x, z)).toBeLessThan(0.03);

          for (let u = -2; u <= 2; u++) {
            for (let v = -2; v <= 2; v++) {
              expect(groundAt(ground, x + u * 0.3, z + v * 0.3)).toBeLessThan(
                shadow.position.y,
              );
            }
          }
        }
      }
    }
  });

  it("keeps every seat's shadow disc on the Vale's flat play area", () => {
    for (const angles of SEAT_RINGS) {
      const parent = new Group();

      new Seating(palette, new Bin(), parent, angles, 0);

      for (const shadow of shadows(parent)) {
        const { x, z } = shadow.position;

        expect(Math.hypot(x, z)).toBeCloseTo(STAND, 6);
      }
    }

    expect(STAND + SHADOW_SIZE / 2).toBeLessThan(PLAY_RADIUS);
  });

  it("stands every figure's boots on the Vale's ground, at every seat, as it sways", () => {
    const grounds = [valeGround(false), valeGround(true)];

    for (const angles of SEAT_RINGS) {
      for (const body of BODIES) {
        const parent = new Group();
        const seating = new Seating(palette, new Bin(), parent, angles, 0);

        seating.set(angles.map((_, i) => player(`p${i}`, { body })));
        seating.settle();

        for (const time of [0, 0.7, 1.3, 2.1, 2.9, 3.6]) {
          seating.update(0, time);
          expectBootsOnGround(seating, grounds);
        }
      }
    }
  });

  it("measures the new figure's soles when a player changes their look", () => {
    const grounds = [valeGround(false), valeGround(true)];
    const parent = new Group();
    const seating = new Seating(palette, new Bin(), parent, ANGLES, 0);
    const measured = vi.spyOn(Box3.prototype, "setFromObject");

    seating.set([player("a"), player("b", { body: "male" })]);
    seating.settle();
    seating.set([
      player("a"),
      player("b", { body: "female", headwear: "wizard", cloak: "white" }),
    ]);
    seating.settle();
    seating.update(0, 1.1);
    const changed = figureOf(seating, "b").group;

    expect(
      measured.mock.calls.some(
        ([node, precise]) => node === changed && precise,
      ),
    ).toBe(true);
    measured.mockRestore();
    expectBootsOnGround(seating, grounds);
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
