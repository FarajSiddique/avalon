import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Vector3,
} from "three";
import { bufferAttribute, isMesh } from "../guards";
import {
  type Bin,
  fbm2,
  type GlowBillboards,
  glowBillboards,
  glowTexture,
  seededRandom,
} from "../kit";
import { Model } from "../model";
import type { Palette } from "../palette";
import { type Castle, castle, rock, standard } from "../props";

const TAU = 2 * Math.PI;

export const PLAY_RADIUS = 7;
export const FOREST_RADIUS = 27;
export const CAMERA_CLEARANCE = 25.5;
const CANOPY_REACH = 0.3;

export const PATH_START = -16;
export const LANTERNS = 10;
const LANTERN_START = -28.5;
const LANTERN_GAP = 2.9;
const HALO_OPACITY = 0.38;

type Point = [number, number, number];

class Landscape {
  private positions: Array<number> = [];
  private colors: Array<number> = [];

  triangle(a: Point, b: Point, c: Point, base: Color, tip: Color): void {
    this.positions.push(...a, ...b, ...c);
    this.colors.push(
      base.r,
      base.g,
      base.b,
      base.r,
      base.g,
      base.b,
      tip.r,
      tip.g,
      tip.b,
    );
  }

  finish(bin: Bin, material: MeshBasicMaterial, name: string): Mesh {
    const geometry = bin.add(new BufferGeometry());

    geometry.setAttribute(
      "position",
      new Float32BufferAttribute(this.positions, 3),
    );
    geometry.setAttribute("color", new Float32BufferAttribute(this.colors, 3));

    const mesh = new Mesh(geometry, material);

    mesh.name = name;

    return mesh;
  }
}

export function groundY(x: number, z: number): number {
  const d = Math.hypot(x, z);

  if (d < PLAY_RADIUS) {
    return -0.01;
  }

  const rise = Math.max(0, Math.min(6, (d - 16) * 0.12));

  return (
    -0.01 +
    rise +
    (fbm2(x * 0.12, z * 0.12) - 0.5) * Math.min(1, (d - PLAY_RADIUS) / 5)
  );
}

export function pathX(z: number): number {
  return Math.sin((z - PATH_START) * 0.135) * 4.5;
}

interface Lanterns {
  object: Group;
  glass: MeshBasicMaterial;
  halos: GlowBillboards;
}

function lanterns(bin: Bin, p: Palette): Lanterns {
  const group = new Group();
  const model = new Model();
  const post = standard(bin, p.trunk);
  const glass = bin.add(
    new MeshBasicMaterial({ color: p.window.clone().multiplyScalar(2.8) }),
  );
  const centres: Array<Vector3> = [];

  for (let i = 0; i < LANTERNS; i++) {
    const z = LANTERN_START - i * LANTERN_GAP;
    const x = pathX(z) + (i % 2 ? 1.9 : -1.9);
    const y = groundY(x, z);

    model.taper(post, [x, y - 0.45, z], [x, y + 1.38, z], 0.11, 0.07, 6);
    model.taper(post, [x, y + 1.29, z], [x, y + 1.46, z], 0.13, 0.27, 6);
    model.taper(glass, [x, y + 1.45, z], [x, y + 1.86, z], 0.16, 0.2, 6);
    model.taper(post, [x, y + 1.86, z], [x, y + 2.17, z], 0.29, 0.016, 6);
    centres.push(new Vector3(x, y + 1.68, z));
  }

  const halos = glowBillboards(
    bin,
    glowTexture(bin, 2.2),
    p["fire-glow"],
    3.4,
    HALO_OPACITY,
    centres,
  );

  halos.object.name = "lantern-halos";
  const posts = model.finish(bin);

  posts.name = "lanterns";
  group.add(posts, halos.object);

  return { object: group, glass, halos };
}

const spread = (v: number) => v * (20 + 70 * v * v);

function clearing(bin: Bin, p: Palette, lite: boolean): Mesh {
  const cells = lite ? 88 : 128;
  const geometry = bin.add(new PlaneGeometry(2, 2, cells, cells));

  geometry.rotateX(-Math.PI / 2);
  const pos = bufferAttribute(geometry, "position");
  const colors = new Float32Array(pos.count * 3);
  const c = new Color();

  for (let i = 0; i < pos.count; i++) {
    const x = spread(pos.getX(i));
    const z = spread(pos.getZ(i));
    const d = Math.hypot(x, z);

    pos.setXYZ(i, x, groundY(x, z), z);
    c.copy(p.ground).lerp(
      p["ground-lit-1"],
      Math.min(1, Math.max(0, (19 - d) / 10)),
    );
    c.lerp(p["ground-lit-2"], Math.max(0, (10 - d) / 8));
    const a =
      (Math.round((Math.atan2(z, x) / TAU) * 10 - 0.5) * TAU) / 10 + TAU / 20;
    const seat = Math.hypot(x - 6.4 * Math.cos(a), z - 6.4 * Math.sin(a));
    const shadow = Math.min(
      1,
      Math.max(0.24, (d - 4) * 1.7),
      0.2 + seat * 0.72,
    );

    c.multiplyScalar(shadow * (0.42 + fbm2(x * 1.7, z * 1.7) * 0.95));

    if (z < -11) {
      const path = Math.max(0, 1 - Math.abs(x - pathX(z)) / 2.2);

      c.lerp(p["log-end"], 0.7 * path * Math.min(1, (-z - 11) / 6));
    }

    c.toArray(colors, i * 3);
  }

  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const ground = new Mesh(
    geometry,
    standard(bin, new Color(1, 1, 1), { vertexColors: true, flat: false }),
  );

  ground.name = "clearing";

  return ground;
}

function meadow(
  bin: Bin,
  p: Palette,
  lite: boolean,
  material: MeshBasicMaterial,
): Mesh {
  const grass = new Landscape();
  const rand = seededRandom(365);

  for (let i = 0; i < (lite ? 1300 : 2800); i++) {
    const a = rand() * TAU;
    const r = PLAY_RADIUS - 0.05 + rand() ** 1.45 * 15;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;

    if (z < -11 && Math.abs(x - pathX(z)) < 1.6) {
      continue;
    }

    const y = groundY(x, z) - 0.052;
    const size = 0.14 + rand() ** 2 * 0.42;
    const tip = p["tree-light"]
      .clone()
      .lerp(p["ground-lit-3"], rand() ** 4 * 0.48);

    for (let j = 0; j < 5; j++) {
      const dx = (rand() - 0.5) * size;
      const dz = (rand() - 0.5) * size;
      const h = size * (0.45 + rand() * 0.65);

      grass.triangle(
        [x + dx - 0.04, y, z + dz],
        [x + dx + 0.04, y, z + dz + 0.05],
        [x + dx * 1.7, y + h, z + dz * 1.8],
        p.tree,
        tip,
      );
    }

    if (i % 11 === 0) {
      const flower = i % 3 === 0 ? p["star-amber"] : p["cloud-edge"];

      for (let j = 0; j < 4; j++) {
        const u = (j * TAU) / 4;

        grass.triangle(
          [x, y + size, z],
          [
            x + 0.06 * Math.cos(u + 1.57),
            y + size + 0.035,
            z + 0.06 * Math.sin(u + 1.57),
          ],
          [x + 0.09 * Math.cos(u), y + size + 0.087, z + 0.09 * Math.sin(u)],
          p["cloud-light"],
          flower,
        );
      }
    }
  }

  return grass.finish(bin, material, "meadow");
}

function forest(
  bin: Bin,
  p: Palette,
  lite: boolean,
  material: MeshBasicMaterial,
): Mesh {
  const rand = seededRandom(49);
  const trees = new Landscape();
  const count = lite ? 112 : 190;
  const tiers = lite ? 7 : 10;
  const boughs = lite ? 9 : 13;

  for (let i = 0; i < count; i++) {
    const a = (TAU * (i + rand())) / count;
    const gap = Math.abs(a - 1.5 * Math.PI);

    if (gap < 0.24) {
      continue;
    }

    const ring = FOREST_RADIUS + rand() * 31;
    const h =
      (5 + rand() ** 1.5 * 11 + (ring - FOREST_RADIUS) * 0.13) *
      Math.min(1, 0.35 + (gap - 0.24) * 3);
    const r = Math.max(ring, CAMERA_CLEARANCE + CANOPY_REACH * h);
    const x = r * Math.cos(a);
    const z = r * Math.sin(a);
    const y = groundY(x, z) - 0.54;
    const top: Point = [x, y + h, z];
    const tint = p.tree.clone().lerp(p["hill-2"], rand() * 0.22);
    const blue = p["tree-light"].clone().lerp(p["hill-1"], rand() * 0.6);

    trees.triangle(
      [x - 0.024 * h, y, z],
      [x + 0.024 * h, y, z],
      top,
      p.trunk,
      tint,
    );
    trees.triangle(
      [x, y, z - 0.024 * h],
      [x, y, z + 0.024 * h],
      top,
      p.trunk,
      tint,
    );

    for (let tier = 0; tier < tiers; tier++) {
      const v = tier / tiers;
      const slope = 0.24 * (1 - v) + 0.038;
      const center: Point = [x, y + h * Math.min(1, 0.37 + 0.8 * v), z];
      const low = 0.12 + 0.78 * v;
      const start = rand() * TAU;
      const branch = (angle: number, length: number, drop: number): Point => [
        x + h * slope * Math.cos(angle) * length,
        y + h * (low - drop),
        z + h * slope * Math.sin(angle) * length,
      ];

      for (let j = 0; j < boughs; j++) {
        const angle = start + (j * TAU) / boughs;
        const end = branch(angle, 0.7 + 0.37 * rand(), 0.05 * rand());
        const shade = tint.clone().lerp(blue, 0.08 + rand() * 0.3 + v * 0.2);

        trees.triangle(
          branch(angle - 3.8 / boughs, 0.48, -0.03),
          end,
          center,
          shade,
          tint,
        );
        trees.triangle(
          end,
          branch(angle + 3.8 / boughs, 0.48, -0.03),
          center,
          tint,
          shade,
        );
      }
    }
  }

  return trees.finish(bin, material, "forest");
}

function ridges(
  bin: Bin,
  p: Palette,
  lite: boolean,
  material: MeshBasicMaterial,
): Mesh {
  const mountains = new Landscape();
  const steps = lite ? 320 : 640;

  for (let layer = 0; layer < 3; layer++) {
    const radius = 105 + layer * 36;
    const bottom = p["hill-3"].clone().lerp(p["cloud-light"], layer * 0.32);
    const crest = p["hill-4"].clone().lerp(p["cloud-bright"], layer * 0.35);

    const point = (i: number): Point => {
      const a = (i * TAU) / steps;
      const x = Math.cos(a);
      const z = Math.sin(a);
      const n = fbm2(7 * x + layer * 13, z * 7, 6);

      return [
        x * radius,
        radius * (0.01 + layer * 0.024 + n * (0.13 + layer * 0.042)),
        z * radius,
      ];
    };

    for (let i = 0; i < steps; i++) {
      const left = point(i);
      const right = point(i + 1);
      const foot: Point = [left[0], -6, left[2]];

      mountains.triangle(foot, [right[0], -6, right[2]], right, bottom, crest);
      mountains.triangle(left, right, foot, crest, bottom);
    }
  }

  return mountains.finish(bin, material, "ridges");
}

export class Vale extends Group {
  readonly scenery: ReadonlyArray<Mesh>;
  private readonly unlit: ReadonlyArray<MeshBasicMaterial>;
  private readonly lights: Lanterns;
  private readonly glass: Color;

  constructor(bin: Bin, p: Palette, lite: boolean) {
    super();
    const near = bin.add(
      new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }),
    );
    const far = bin.add(
      new MeshBasicMaterial({
        vertexColors: true,
        side: DoubleSide,
        fog: false,
      }),
    );

    const lights = lanterns(bin, p);

    this.add(
      clearing(bin, p, lite),
      meadow(bin, p, lite, near),
      forest(bin, p, lite, near),
      ridges(bin, p, lite, far),
      lights.object,
    );
    const meshes: Array<Mesh> = [];

    this.traverse((node) => {
      if (isMesh(node) && node !== lights.halos.object) {
        meshes.push(node);
      }
    });
    this.scenery = meshes;
    this.unlit = [near, far];
    this.lights = lights;
    this.glass = lights.glass.color.clone();
  }

  dim(level: number): void {
    for (const material of this.unlit) {
      material.color.setScalar(level);
    }

    this.lights.glass.color.copy(this.glass).multiplyScalar(level);
    this.lights.halos.opacity.value = HALO_OPACITY * level;
  }
}

export const KEEP_SEAT = 6.8;

export interface Stronghold {
  keep: Castle;
  hill: Mesh;
}

export function stronghold(bin: Bin, p: Palette): Stronghold {
  const keep = castle(bin, p, p["hill-2"], 21);

  keep.scale.setScalar(3.9);
  keep.position.set(0, KEEP_SEAT, -70);
  const hill = rock(bin, standard(bin, p["hill-3"]), 16, 9);

  hill.scale.set(1.4, 0.45, 1);
  hill.position.set(0, 0.5, -72);

  return { keep, hill };
}

export function vale(bin: Bin, p: Palette, lite: boolean): Vale {
  return new Vale(bin, p, lite);
}
