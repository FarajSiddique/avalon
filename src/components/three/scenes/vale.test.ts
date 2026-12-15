import {
  type BufferGeometry,
  Color,
  Group,
  type Material,
  type Mesh,
  type Object3D,
  Raycaster,
  type Texture,
  Vector3,
} from "three";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  isBasicMaterial,
  isMesh,
  isShaderMaterial,
  isStandardMaterial,
} from "../guards";
import { Bin } from "../kit";
import type { Palette } from "../palette";
import { castle, mergeBackdrop, wavePennants } from "../props";
import {
  CAMERA_CLEARANCE,
  groundY,
  LANTERNS,
  PLAY_RADIUS,
  stronghold,
  type Vale,
  vale,
} from "./vale";
import { flightOrbit, heroOrbit, type Orbit } from "./star-table-orbit";

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in palette: every token reads as one colour
const palette = new Proxy(
  {},
  { get: () => new Color(0.5, 0.4, 0.3) },
) as Palette;

const fakeCanvas = {
  width: 0,
  height: 0,
  getContext: () => ({
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
    }),
    putImageData: () => undefined,
  }),
};

vi.stubGlobal("document", { createElement: () => fakeCanvas });

afterAll(() => {
  vi.unstubAllGlobals();
});

const TABLE_EDGE = 6;

function named(root: Object3D, name: string): Mesh {
  const found = root.getObjectByName(name);

  if (!found || !isMesh(found)) {
    throw new Error(`No mesh named ${name}`);
  }

  return found;
}

function positions(mesh: Mesh): Array<number> {
  return Array.from(mesh.geometry.getAttribute("position").array);
}

function triangles(geometry: BufferGeometry): number {
  return (geometry.index?.count ?? geometry.getAttribute("position").count) / 3;
}

function meshes(root: Object3D): Array<Mesh> {
  const found: Array<Mesh> = [];

  root.traverse((node) => {
    if (isMesh(node)) {
      found.push(node);
    }
  });

  return found;
}

function eachVertex(
  mesh: Mesh,
  visit: (x: number, y: number, z: number) => void,
): void {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.getAttribute("position");

  for (let i = 0; i < pos.count; i++) {
    visit(pos.getX(i), pos.getY(i), pos.getZ(i));
  }
}

const HALO_SIZE = 3.4;
const NEAR_MARGIN = 0.5;

function cameraSweep(): Array<Orbit> {
  const heights = [-1, -0.5, 0, 0.5, 1];
  const paths = [undefined, "create", "join", "back"] as const;
  const out: Array<Orbit> = [];

  for (const aspect of [0.46, 1.6]) {
    for (let time = 0; time < 80; time += 4) {
      for (const y of heights) {
        const hero = heroOrbit(time, { x: 0, y }, aspect);

        out.push(hero);

        for (const dist of [10, 14.5, 15.5, 21]) {
          for (const height of [3.4, 6.35, 10.3, 16.2]) {
            for (const path of paths) {
              for (let blend = 0.05; blend < 1; blend += 0.05) {
                out.push(
                  flightOrbit(hero, { az: 0, dist, height }, blend, path),
                );
              }
            }
          }
        }
      }
    }
  }

  return out;
}

function glowLevels(root: Object3D): Array<number> {
  const levels: Array<number> = [];

  for (const mesh of meshes(root)) {
    for (const material of [mesh.material].flat()) {
      if (isBasicMaterial(material)) {
        levels.push(material.color.r, material.color.g, material.color.b);
      } else if (isStandardMaterial(material)) {
        levels.push(
          material.emissive.r * material.emissiveIntensity,
          material.emissive.g * material.emissiveIntensity,
        );
      } else if (isShaderMaterial(material)) {
        levels.push(Number(material.uniforms.opacity?.value ?? 0));
      }
    }
  }

  return levels;
}

function expectDims(root: Object3D, dim: (level: number) => void): void {
  const full = glowLevels(root);

  dim(0.4);
  dim(0.4);
  const dimmed = glowLevels(root);

  expect(full.some((level) => level > 0)).toBe(true);
  dimmed.forEach((level, i) => {
    expect(level).toBeCloseTo(0.4 * (full[i] ?? 0));
  });
  dim(1);
  expect(glowLevels(root)).toEqual(full);
}

type Disposable = BufferGeometry | Material | Texture;

function textures(material: Material): Array<Texture> {
  const slots: Array<unknown> = [
    "map" in material ? material.map : undefined,
    ...(isShaderMaterial(material)
      ? Object.values(material.uniforms).map((u: { value: unknown }) => u.value)
      : []),
  ];

  return slots.filter(
    (slot): slot is Texture =>
      typeof slot === "object" &&
      slot !== null &&
      "isTexture" in slot &&
      slot.isTexture === true,
  );
}

function build(lite: boolean): Vale {
  return vale(new Bin(), palette, lite);
}

describe("the moonlit vale", () => {
  const high = build(false);
  const lite = build(true);

  it("draws the same landscape from the same seeds", () => {
    const again = build(false);

    for (const name of ["clearing", "meadow", "forest", "ridges"]) {
      expect(positions(named(again, name))).toEqual(
        positions(named(high, name)),
      );
    }
  });

  it("keeps the play area flat and free of foliage", () => {
    for (let a = 0; a < 2 * Math.PI; a += 0.3) {
      for (const r of [0, 2, 4.7, 6.4, PLAY_RADIUS - 0.01]) {
        expect(groundY(Math.cos(a) * r, Math.sin(a) * r)).toBe(-0.01);
      }
    }

    for (const name of ["meadow", "forest"]) {
      eachVertex(named(high, name), (x, _y, z) => {
        expect(Math.hypot(x, z)).toBeGreaterThan(TABLE_EDGE);
      });
    }
  });

  it("keeps every tree outside the ring the landing and flight cameras sweep", () => {
    for (const scene of [high, lite]) {
      eachVertex(named(scene, "forest"), (x, _y, z) => {
        expect(Math.hypot(x, z)).toBeGreaterThanOrEqual(CAMERA_CLEARANCE);
      });
    }
  });

  it("keeps every lantern and halo out of the hero orbit and both flights", () => {
    const halos = named(high, "lantern-halos");
    const centres = halos.geometry.getAttribute("position");
    const reach = HALO_SIZE / 2 + NEAR_MARGIN;
    const sweep = cameraSweep();
    let lowest = Infinity;

    for (const post of meshes(
      high.getObjectByName("lanterns") ?? new Group(),
    )) {
      eachVertex(post, (_x, y) => {
        lowest = Math.min(lowest, y);
      });
    }

    for (let i = 0; i < centres.count; i += 4) {
      const ring = Math.hypot(centres.getX(i), centres.getZ(i));
      const top = centres.getY(i) + HALO_SIZE / 2 + NEAR_MARGIN;
      const bottom = Math.min(lowest, centres.getY(i) - HALO_SIZE / 2);

      const hits = sweep.filter(
        (camera) =>
          Math.abs(camera.dist - ring) < reach &&
          camera.height > bottom - NEAR_MARGIN &&
          camera.height < top,
      );

      expect(hits, `lantern ${i / 4} at ${ring.toFixed(1)}`).toEqual([]);
    }
  });

  it("keeps the ground and grass under the lowest flight path", () => {
    for (const name of ["clearing", "meadow"]) {
      eachVertex(named(high, name), (x, y, z) => {
        if (Math.hypot(x, z) <= CAMERA_CLEARANCE) {
          expect(y).toBeLessThan(2.1);
        }
      });
    }
  });

  it("keeps every landmark on the lite path with fewer triangles", () => {
    for (const name of ["clearing", "meadow", "forest", "ridges"]) {
      expect(triangles(named(lite, name).geometry)).toBeLessThan(
        triangles(named(high, name).geometry),
      );
    }

    for (const scene of [high, lite]) {
      expect(triangles(named(scene, "lantern-halos").geometry)).toBe(
        2 * LANTERNS,
      );
      expect(scene.getObjectByName("lanterns")).toBeDefined();
    }
  });

  it("draws every lantern halo in one billboard mesh", () => {
    const halos = named(high, "lantern-halos");

    expect(halos.children).toHaveLength(0);
    expect(Array.isArray(halos.material)).toBe(false);
    expect(halos.geometry.getAttribute("corner").count).toBe(4 * LANTERNS);
  });

  it("lists every static mesh as scenery, leaving the halos to blend", () => {
    const halos = named(high, "lantern-halos");

    expect(new Set(high.scenery)).toEqual(
      new Set(meshes(high).filter((m) => m !== halos)),
    );
  });

  it("dims everything that glows on its own with the ending", () => {
    const scene = build(false);

    expectDims(scene, (level) => scene.dim(level));
  });

  it("frees every geometry, material and texture on clean-up", () => {
    const bin = new Bin();
    const scene = vale(bin, palette, false);
    const owned = new Set<Disposable>();
    const freed = new Set<Disposable>();

    for (const mesh of meshes(scene)) {
      owned.add(mesh.geometry);

      for (const material of [mesh.material].flat()) {
        owned.add(material);

        for (const texture of textures(material)) {
          owned.add(texture);
        }
      }
    }

    for (const item of owned) {
      item.addEventListener("dispose", () => freed.add(item));
    }

    bin.dispose();
    expect(owned.size).toBeGreaterThan(8);
    expect([...owned].filter((item) => !freed.has(item))).toEqual([]);
  });
});

describe("the castle", () => {
  it("batches its stonework and keeps its pennants waving", () => {
    const keep = castle(new Bin(), palette, new Color(0.3, 0.3, 0.4), 21);
    const parts = meshes(keep);
    const pennants = parts.filter((m) => m.name === "pennant");

    expect(parts.length - pennants.length).toBeLessThanOrEqual(3);
    expect(pennants.length).toBeGreaterThanOrEqual(7);

    const flag = pennants[0];

    if (!flag) {
      throw new Error("No pennant");
    }

    const before = Array.from(positions(flag));

    wavePennants(keep, 1.3);
    expect(Array.from(positions(flag))).not.toEqual(before);
  });

  it("dims its glowing stone, windows and pennants with the ending", () => {
    const keep = castle(new Bin(), palette, new Color(0.3, 0.3, 0.4), 21);

    expectDims(keep, (level) => keep.dim(level));
  });
});

describe("the keep on its hill", () => {
  it("stands every wall and tower foot on the hill or the vale", () => {
    const bin = new Bin();
    const { keep, hill } = stronghold(bin, palette);
    const ground = named(vale(bin, palette, false), "clearing");
    const caster = new Raycaster();
    const down = new Vector3(0, -1, 0);
    const stonework = meshes(keep).filter((m) => m.name !== "pennant");
    const corners: Array<Vector3> = [];

    keep.updateWorldMatrix(true, true);
    hill.updateWorldMatrix(true, false);

    for (const part of stonework) {
      const pos = part.geometry.getAttribute("position");

      for (let i = 0; i < pos.count; i++) {
        corners.push(
          part.localToWorld(new Vector3().fromBufferAttribute(pos, i)),
        );
      }
    }

    const sole = Math.min(...corners.map((c) => c.y));
    const feet = corners.filter((c) => c.y - sole < 0.01);
    const gaps = feet.map((foot) => {
      caster.set(new Vector3(foot.x, 100, foot.z), down);
      const [hit] = caster.intersectObjects([hill, ground]);

      return foot.y - (hit?.point.y ?? -Infinity);
    });

    expect(feet.length).toBeGreaterThan(20);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(0);
  });
});

describe("the low tier backdrop", () => {
  it("merges the vale and keep without losing vertex colours or shading", () => {
    const bin = new Bin();
    const scene = new Group();
    const land = vale(bin, palette, true);
    const { keep, hill } = stronghold(bin, palette);

    scene.add(land, keep, hill);
    const stonework = meshes(keep).filter((m) => m.name !== "pennant");
    const statics = [...land.scenery, hill, ...stonework];
    const before = statics.reduce((n, m) => n + triangles(m.geometry), 0);

    mergeBackdrop(bin, scene, statics);
    const merged = scene.children.filter(isMesh);
    const after = merged.reduce((n, m) => n + triangles(m.geometry), 0);

    expect(after).toBe(before);
    expect(merged.length).toBeLessThan(statics.length);
    expect(merged.length).toBeLessThanOrEqual(8);

    const smooth = merged.find(
      (m) =>
        !Array.isArray(m.material) &&
        isStandardMaterial(m.material) &&
        !m.material.flatShading,
    );

    expect(smooth?.geometry.getAttribute("color")).toBeDefined();
    expect(
      merged.filter(
        (m) =>
          !Array.isArray(m.material) &&
          isBasicMaterial(m.material) &&
          m.material.vertexColors,
      ),
    ).toHaveLength(2);
    expect(meshes(keep).every((m) => m.name === "pennant")).toBe(true);
    expectDims(scene, (level) => {
      land.dim(level);
      keep.dim(level);
    });
  });
});
