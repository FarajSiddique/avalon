import {
  Color,
  DoubleSide,
  type EventDispatcher,
  Matrix4,
  type Mesh,
  type Object3D,
  Texture,
  Vector3,
} from "three";
import { describe, expect, it, vi } from "vitest";
import {
  BODIES,
  CLOAKS,
  DEFAULT_AVATAR,
  EMBLEMS,
  HEADWEAR,
  SKINS,
  type Avatar,
  type Body,
  type Emblem,
} from "@/shared/avatar";
import { EmblemTextures, figure } from "./avatar";
import {
  breadthOf,
  HEAD_SHAPE,
  MANTLE_DEPTH,
  MANTLE_PROFILE,
  NECK,
  NECKLINE,
  SHOULDER_PAD,
  TORSO_DEPTH,
  torsoProfile,
} from "./costume";
import { isColorMaterial, isMesh, isStandardMaterial } from "./guards";
import { Bin } from "./kit";
import type { Palette } from "./palette";
import { settingLimits } from "./scene-settings";

class BlankEmblems extends EmblemTextures {
  override get(): Texture {
    return new Texture();
  }
}

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in palette: every token reads as one colour
const palette = new Proxy(
  {},
  { get: () => new Color(0.5, 0.4, 0.3) },
) as Palette;

const headLimit = settingLimits.find(([key]) => key === "head");
const HEAD_SIZES = [headLimit?.[1] ?? 1, 1, headLimit?.[2] ?? 1] as const;
const CLEARANCE = 0.012;
const LONG_HAIRED = ["circlet", "cap", "wizard", "bare"] as const;

class NamedEmblems extends EmblemTextures {
  override get(emblem: Emblem): Texture {
    const texture = new Texture();

    texture.name = emblem;

    return texture;
  }
}

function tokenHue(token: string): number {
  let hash = 7;

  for (const char of token) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 997;
  }

  return hash / 997;
}

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in palette: every token reads as its own colour
const tokenPalette = new Proxy(
  {},
  { get: (_, token) => new Color().setHSL(tokenHue(String(token)), 0.6, 0.45) },
) as Palette;

function drawing(look: Avatar): string {
  const built = figure(tokenPalette, look, new NamedEmblems(new Bin()));
  const parts: Array<string> = [];

  built.group.traverse((node) => {
    if (!isMesh(node)) {
      return;
    }

    const materials = Array.isArray(node.material)
      ? node.material
      : [node.material];

    parts.push(
      [
        node.name,
        node.geometry.getAttribute("position").count,
        ...materials.map((material) =>
          isColorMaterial(material)
            ? `${material.color.getHexString()}:map:${material.map?.name ?? ""}`
            : material.type,
        ),
      ].join(" "),
    );
  });
  built.dispose();

  return parts.toSorted().join("\n");
}

function resources(group: Object3D): Set<EventDispatcher<{ dispose: object }>> {
  const found = new Set<EventDispatcher<{ dispose: object }>>();

  group.traverse((node) => {
    if (isMesh(node)) {
      found.add(node.geometry);

      for (const material of [node.material].flat()) {
        found.add(material);
      }
    }
  });

  return found;
}

function avatar(overrides: Partial<Avatar>): Avatar {
  return { ...DEFAULT_AVATAR, body: "female", ...overrides };
}

function made(look: Avatar, size = 1) {
  const built = figure(palette, look, new BlankEmblems(new Bin()));

  built.poseHead(size, 0);
  built.group.updateMatrixWorld(true);

  return built;
}

function meshes(look: Avatar, size = 1, name?: string): Array<Mesh> {
  const found: Array<Mesh> = [];

  made(look, size).group.traverse((node) => {
    if (isMesh(node) && (name === undefined || node.name === name)) {
      found.push(node);
    }
  });

  return found;
}

function surfacePoints(mesh: Mesh): Array<Vector3> {
  const position = mesh.geometry.getAttribute("position");
  const index = mesh.geometry.getIndex();
  const points: Array<Vector3> = [];
  const corner = (i: number) =>
    new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i);
  const count = index ? index.count : position.count;
  const steps = 6;

  for (let t = 0; t < count; t += 3) {
    const [a, b, c] = [corner(t), corner(t + 1), corner(t + 2)];

    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps - i; j++) {
        const u = i / steps;
        const v = j / steps;

        points.push(
          a
            .clone()
            .multiplyScalar(1 - u - v)
            .addScaledVector(b, u)
            .addScaledVector(c, v)
            .applyMatrix4(mesh.matrixWorld),
        );
      }
    }
  }

  return points;
}

function insideHead(p: Vector3, size: number): boolean {
  const [cx, cy, cz] = HEAD_SHAPE.center;
  const [rx, ry, rz] = HEAD_SHAPE.radii;
  const y = NECKLINE + (cy - NECKLINE) * size;
  const grown = (r: number) => (r * size + CLEARANCE) ** 2;

  return (
    (p.x - cx * size) ** 2 / grown(rx) +
      (p.y - y) ** 2 / grown(ry) +
      (p.z - cz * size) ** 2 / grown(rz) <
    1
  );
}

function radiusAt(
  profile: ReadonlyArray<readonly [number, number]>,
  y: number,
): number {
  let widest = 0;

  for (let i = 1; i < profile.length; i++) {
    const [r0, y0] = profile[i - 1] ?? [0, 0];
    const [r1, y1] = profile[i] ?? [0, 0];

    if (y >= Math.min(y0, y1) && y <= Math.max(y0, y1) && y0 !== y1) {
      widest = Math.max(widest, r0 + ((r1 - r0) * (y - y0)) / (y1 - y0));
    }
  }

  return widest;
}

function insideTurned(
  p: Vector3,
  profile: ReadonlyArray<readonly [number, number]>,
  breadth: number,
  depth: number,
): boolean {
  const r = radiusAt(profile, p.y);

  return (
    r > 0 &&
    (p.x / (r * breadth + CLEARANCE)) ** 2 +
      (p.z / (r * depth + CLEARANCE)) ** 2 <
      1
  );
}

function insideShoulder(p: Vector3, body: Body): boolean {
  const w = breadthOf(body);

  return [-1, 1].some((side) => {
    const angle = side * SHOULDER_PAD.tilt;
    const dx = p.x - side * w * SHOULDER_PAD.x;
    const dy = p.y - SHOULDER_PAD.y;
    const x = dx * Math.cos(angle) - dy * Math.sin(angle);
    const y = dx * Math.sin(angle) + dy * Math.cos(angle);
    const [rx, ry, rz] = SHOULDER_PAD.radii;

    return (
      (x / (rx + CLEARANCE)) ** 2 +
        (y / (ry + CLEARANCE)) ** 2 +
        (p.z / (rz + CLEARANCE)) ** 2 <
      1
    );
  });
}

function insideBody(p: Vector3, body: Body): boolean {
  const w = breadthOf(body);

  return (
    insideTurned(p, torsoProfile(body), w, TORSO_DEPTH) ||
    insideTurned(p, MANTLE_PROFILE, w, MANTLE_DEPTH) ||
    (p.y >= NECK.from &&
      p.y <= NECK.to &&
      Math.hypot(p.x, p.z) < NECK.radius + CLEARANCE) ||
    insideShoulder(p, body)
  );
}

const HEAD_VIEW = { center: new Vector3(0, 1.3, 0), half: 0.36, step: 0.003 };

const REAR_VIEWS = [
  [135, 30],
  [180, 40],
  [225, 30],
  [225, 45],
  [100, 40],
  [260, 40],
] as const;

function rays(
  look: Avatar,
  size: number,
  azimuth: number,
  elevation: number,
): Array<Array<string>> {
  const toCamera = new Vector3(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation),
  );
  const right = new Vector3(0, 1, 0).cross(toCamera).normalize();
  const up = toCamera.clone().cross(right).normalize();
  const cells = Math.round((HEAD_VIEW.half * 2) / HEAD_VIEW.step) + 1;
  const found: Array<Array<{ depth: number; name: string }>> = Array.from(
    { length: cells * cells },
    () => [],
  );

  const view = (v: Vector3) => {
    const d = v.clone().sub(HEAD_VIEW.center);

    return {
      col: (d.dot(right) + HEAD_VIEW.half) / HEAD_VIEW.step,
      row: (d.dot(up) + HEAD_VIEW.half) / HEAD_VIEW.step,
      depth: d.dot(toCamera),
    };
  };

  for (const mesh of meshes(look, size)) {
    const material = mesh.material;
    const twoSided = !Array.isArray(material) && material.side === DoubleSide;
    const position = mesh.geometry.getAttribute("position");
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : position.count;
    const corner = (i: number) =>
      new Vector3()
        .fromBufferAttribute(position, index ? index.getX(i) : i)
        .applyMatrix4(mesh.matrixWorld);

    for (let t = 0; t < count; t += 3) {
      const a = corner(t);
      const b = corner(t + 1);
      const c = corner(t + 2);
      const facing = b.clone().sub(a).cross(c.clone().sub(a)).dot(toCamera);

      if (!twoSided && facing <= 0) {
        continue;
      }

      const [pa, pb, pc] = [view(a), view(b), view(c)];
      const area =
        (pb.col - pa.col) * (pc.row - pa.row) -
        (pc.col - pa.col) * (pb.row - pa.row);

      if (Math.abs(area) < 1e-12) {
        continue;
      }

      const lowCol = Math.max(0, Math.ceil(Math.min(pa.col, pb.col, pc.col)));
      const highCol = Math.min(
        cells - 1,
        Math.floor(Math.max(pa.col, pb.col, pc.col)),
      );
      const lowRow = Math.max(0, Math.ceil(Math.min(pa.row, pb.row, pc.row)));
      const highRow = Math.min(
        cells - 1,
        Math.floor(Math.max(pa.row, pb.row, pc.row)),
      );

      for (let row = lowRow; row <= highRow; row++) {
        for (let col = lowCol; col <= highCol; col++) {
          const u =
            ((pb.col - col) * (pc.row - row) -
              (pc.col - col) * (pb.row - row)) /
            area;
          const v =
            ((pc.col - col) * (pa.row - row) -
              (pa.col - col) * (pc.row - row)) /
            area;
          const w = 1 - u - v;

          if (u >= 0 && v >= 0 && w >= 0) {
            found[row * cells + col]?.push({
              depth: u * pa.depth + v * pb.depth + w * pc.depth,
              name: mesh.name,
            });
          }
        }
      }
    }
  }

  return found.map((hits) =>
    hits.sort((x, y) => y.depth - x.depth).map((hit) => hit.name),
  );
}

function neighbours(cell: number, cells: number): Array<number> {
  const row = Math.floor(cell / cells);
  const col = cell % cells;

  return [
    row > 0 ? cell - cells : -1,
    row < cells - 1 ? cell + cells : -1,
    col > 0 ? cell - 1 : -1,
    col < cells - 1 ? cell + 1 : -1,
  ].filter((next) => next >= 0);
}

function holesInHair(hits: ReadonlyArray<ReadonlyArray<string>>): number {
  const cells = Math.round(Math.sqrt(hits.length));
  const hit = hits.map((names) => names.length > 0);
  const seen = new Set<number>();
  let count = 0;

  for (let start = 0; start < hit.length; start++) {
    if (hit[start] || seen.has(start)) {
      continue;
    }

    const region: Array<number> = [];
    const queue = [start];
    let edge = false;
    let framedByHair = false;

    while (queue.length > 0) {
      const cell = queue.pop() ?? 0;

      if (seen.has(cell)) {
        continue;
      }

      seen.add(cell);
      region.push(cell);
      const next = neighbours(cell, cells);

      edge ||= next.length < 4;

      for (const n of next) {
        if (!hit[n]) {
          queue.push(n);
        } else if (hits[n]?.[0] === "long-hair") {
          framedByHair = true;
        }
      }
    }

    if (!edge && framedByHair) {
      count += region.length;
    }
  }

  return count;
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;

describe("long hair", () => {
  for (const headwear of LONG_HAIRED) {
    for (const size of HEAD_SIZES) {
      describe(`with the ${headwear} at head size ${size}`, () => {
        const hair = meshes(avatar({ headwear }), size, "long-hair");
        const points = hair.flatMap(surfacePoints);

        it("is drawn once", () => {
          expect(hair).toHaveLength(1);
        });

        it("stays outside the head", () => {
          expect(points.filter((p) => insideHead(p, size))).toEqual([]);
        });

        it("stays outside the mantle, the neck and the shoulders", () => {
          expect(points.filter((p) => insideBody(p, "female"))).toEqual([]);
        });

        it("keeps its edges behind the ear line", () => {
          expect(Math.max(...points.map((p) => p.z))).toBeLessThan(0);
        });

        it("leaves no gap in the hair to see through from behind", () => {
          const seen: Array<string> = [];

          for (const [azimuth, elevation] of REAR_VIEWS) {
            const count = holesInHair(
              rays(
                avatar({ headwear }),
                size,
                radians(azimuth),
                radians(elevation),
              ),
            );

            if (count > 0) {
              seen.push(`${azimuth}° around, ${elevation}° up: ${count}`);
            }
          }

          expect(seen).toEqual([]);
        }, 120_000);
      });
    }
  }

  for (const brimmed of ["cap", "wizard"] as const) {
    for (const size of HEAD_SIZES) {
      it(`stays under the ${brimmed} at head size ${size}, never through its brim or crown`, () => {
        const seen: Array<string> = [];

        for (const [azimuth, elevation] of [
          [180, 20],
          [180, 40],
          [135, 40],
          [225, 40],
          [90, 10],
          [270, 10],
        ] as const) {
          const through = rays(
            avatar({ headwear: brimmed }),
            size,
            radians(azimuth),
            radians(elevation),
          ).filter(
            (names) => names[0] === "long-hair" && names.includes(brimmed),
          );

          if (through.length > 0) {
            seen.push(
              `${azimuth}° around, ${elevation}° up: ${through.length}`,
            );
          }
        }

        expect(seen).toEqual([]);
      }, 120_000);
    }
  }

  it("is not drawn on male figures or under the hood and helm", () => {
    for (const headwear of HEADWEAR) {
      expect(
        meshes(avatar({ body: "male", headwear }), 1, "long-hair"),
      ).toEqual([]);
    }

    for (const headwear of ["hood", "helm"] as const) {
      expect(meshes(avatar({ headwear }), 1, "long-hair")).toEqual([]);
    }
  });
});

describe("the figure", () => {
  it("builds every headwear on both bodies without a three.js error", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      for (const body of BODIES) {
        for (const headwear of HEADWEAR) {
          made(avatar({ body, headwear })).dispose();
        }
      }

      expect(logged.mock.calls).toEqual([]);
    } finally {
      logged.mockRestore();
    }
  });

  it("draws every skin, cloak, headwear and emblem differently on both bodies", () => {
    const options: Array<Array<Partial<Avatar>>> = [
      SKINS.map((skin) => ({ skin })),
      CLOAKS.map((cloak) => ({ cloak })),
      HEADWEAR.map((headwear) => ({ headwear })),
      EMBLEMS.map((emblem) => ({ emblem })),
    ];

    for (const body of BODIES) {
      for (const looks of options) {
        const drawn = looks.map((look) => drawing(avatar({ body, ...look })));

        expect(new Set(drawn).size).toBe(looks.length);
      }
    }
  });

  it("shows the picked emblem on the chest", () => {
    for (const emblem of EMBLEMS) {
      expect(drawing(avatar({ emblem }))).toContain(`map:${emblem}`);
    }
  });

  it("wears a plain, unlit wizard hat only when it is picked", () => {
    for (const body of BODIES) {
      const hat = meshes(avatar({ body, headwear: "wizard" }), 1, "wizard");

      expect(hat).toHaveLength(1);

      for (const { material } of hat) {
        const felt = Array.isArray(material) ? null : material;

        expect(
          felt && isStandardMaterial(felt) ? felt.emissive.getHex() : -1,
        ).toBe(0);
      }

      expect(meshes(avatar({ body, headwear: "cap" }), 1, "wizard")).toEqual(
        [],
      );
    }
  });

  it("keeps the white cloak's mantle within the colour range", () => {
    const built = made(avatar({ cloak: "white" }));

    built.group.traverse((node) => {
      const material =
        isMesh(node) && !Array.isArray(node.material) ? node.material : null;

      if (material && isStandardMaterial(material)) {
        const { r, g, b } = material.color;

        expect(Math.max(r, g, b)).toBeLessThanOrEqual(1);
      }
    });
  });

  it("turns and sizes the head about the neckline, leaving the body still", () => {
    const built = made(avatar({}));
    const [body, head] = built.group.children;

    built.poseHead(HEAD_SIZES[2], 0.1);
    head?.updateMatrix();
    const neck = new Vector3(0, NECKLINE, 0).applyMatrix4(
      head?.matrix ?? new Matrix4(),
    );

    expect(head?.rotation.y).toBe(0.1);
    expect(head?.scale.x).toBe(HEAD_SIZES[2]);
    expect(neck.y).toBeCloseTo(NECKLINE);
    expect(body?.rotation.y).toBe(0);
    expect(body?.scale.x).toBe(1);
  });

  it("frees its geometry and materials on dispose", () => {
    const built = made(avatar({ headwear: "wizard" }));
    const owned = resources(built.group);
    const disposed = new Set<EventDispatcher<{ dispose: object }>>();

    for (const resource of owned) {
      resource.addEventListener("dispose", () => disposed.add(resource));
    }

    built.dispose();

    expect(owned.size).toBeGreaterThan(0);
    expect(disposed).toEqual(owned);
  });
});
