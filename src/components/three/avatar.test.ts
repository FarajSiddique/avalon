import { Color, type Mesh, Raycaster, Texture, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { DEFAULT_AVATAR, type Avatar } from "@/shared/avatar";
import { EmblemTextures, figure } from "./avatar";
import { isMesh } from "./guards";
import { Bin } from "./kit";
import type { Palette } from "./palette";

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

const HEAD = { center: new Vector3(0, 1.32, 0), radius: 0.22 };
const COLLAR = { y: 1.08, major: 0.145, minor: 0.06, breadth: 0.94 };
const FEMALE_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.52, 0],
  [0.5, 0.05],
  [0.38, 0.26],
  [0.27, 0.56],
  [0.23, 0.72],
  [0.26, 0.84],
  [0.21, 0.97],
  [0.12, 1.07],
  [0.01, 1.1],
];
const CLEARANCE = 0.012;

function avatar(overrides: Partial<Avatar>): Avatar {
  return { ...DEFAULT_AVATAR, body: "female", ...overrides };
}

function built(look: Avatar) {
  const made = figure(palette, look, new BlankEmblems(new Bin()));

  made.group.updateMatrixWorld(true);

  return made.group;
}

function longHair(look: Avatar): Array<Mesh> {
  const group = built(look);
  const found: Array<Mesh> = [];

  group.traverse((node) => {
    if (isMesh(node) && node.name === "long-hair") {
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
  const steps = 8;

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

function bodyRadius(y: number): number {
  for (let i = 1; i < FEMALE_PROFILE.length; i++) {
    const [r0, y0] = FEMALE_PROFILE[i - 1] ?? [0, 0];
    const [r1, y1] = FEMALE_PROFILE[i] ?? [0, 0];

    if (y >= y0 && y <= y1) {
      return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
    }
  }

  return 0;
}

function insideBody(p: Vector3): boolean {
  const r = bodyRadius(p.y) + CLEARANCE;

  return (p.x / COLLAR.breadth / r) ** 2 + (p.z / r) ** 2 < 1;
}

function insideCollar(p: Vector3): boolean {
  const ring = Math.hypot(p.x / COLLAR.breadth, p.z) - COLLAR.major;

  return Math.hypot(ring, p.y - COLLAR.y) < COLLAR.minor + CLEARANCE;
}

const HEAD_VIEW = { center: new Vector3(0, 1.3, 0), half: 0.32, step: 0.003 };

const REAR_VIEWS = [
  [135, 30],
  [135, 45],
  [225, 30],
  [225, 45],
  [100, 40],
  [260, 40],
] as const;

function rays(
  look: Avatar,
  azimuth: number,
  elevation: number,
): Array<Array<string>> {
  const group = built(look);
  const toCamera = new Vector3(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation),
  );
  const right = new Vector3(0, 1, 0).cross(toCamera).normalize();
  const up = toCamera.clone().cross(right).normalize();
  const size = Math.round((HEAD_VIEW.half * 2) / HEAD_VIEW.step) + 1;
  const ray = new Raycaster();
  const direction = toCamera.clone().negate();
  const hits: Array<Array<string>> = [];

  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const origin = HEAD_VIEW.center
        .clone()
        .addScaledVector(right, col * HEAD_VIEW.step - HEAD_VIEW.half)
        .addScaledVector(up, row * HEAD_VIEW.step - HEAD_VIEW.half)
        .addScaledVector(toCamera, 3);

      ray.set(origin, direction);
      hits.push(ray.intersectObject(group, true).map((hit) => hit.object.name));
    }
  }

  return hits;
}

function holesSeenFrom(
  look: Avatar,
  azimuth: number,
  elevation: number,
): number {
  const group = built(look);
  const toCamera = new Vector3(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation),
  );
  const right = new Vector3(0, 1, 0).cross(toCamera).normalize();
  const up = toCamera.clone().cross(right).normalize();
  const size = Math.round((HEAD_VIEW.half * 2) / HEAD_VIEW.step) + 1;
  const ray = new Raycaster();
  const direction = toCamera.clone().negate();
  const hit: Array<boolean> = [];

  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const origin = HEAD_VIEW.center
        .clone()
        .addScaledVector(right, col * HEAD_VIEW.step - HEAD_VIEW.half)
        .addScaledVector(up, row * HEAD_VIEW.step - HEAD_VIEW.half)
        .addScaledVector(toCamera, 3);

      ray.set(origin, direction);
      hit.push(ray.intersectObject(group, true).length > 0);
    }
  }

  const open = new Set<number>();
  const queue: Array<number> = [];

  for (let i = 0; i < size; i++) {
    queue.push(i, (size - 1) * size + i, i * size, i * size + size - 1);
  }

  while (queue.length > 0) {
    const cell = queue.pop() ?? 0;

    if (open.has(cell) || hit[cell]) {
      continue;
    }

    open.add(cell);
    const row = Math.floor(cell / size);
    const col = cell % size;

    if (row > 0) {
      queue.push(cell - size);
    }

    if (row < size - 1) {
      queue.push(cell + size);
    }

    if (col > 0) {
      queue.push(cell - 1);
    }

    if (col < size - 1) {
      queue.push(cell + 1);
    }
  }

  return hit.filter((h, cell) => !h && !open.has(cell)).length;
}

describe("long hair", () => {
  for (const headwear of ["circlet", "cap", "wizard", "bare"] as const) {
    describe(`with the ${headwear}`, () => {
      const hair = longHair(avatar({ headwear }));
      const points = hair.flatMap(surfacePoints);

      it("is drawn once", () => {
        expect(hair).toHaveLength(1);
      });

      it("stays outside the head", () => {
        const closest = Math.min(
          ...points.map((p) => p.distanceTo(HEAD.center)),
        );

        expect(closest).toBeGreaterThan(HEAD.radius + CLEARANCE);
      });

      it("stays outside the collar and the shoulders", () => {
        expect(points.filter(insideCollar)).toEqual([]);
        expect(points.filter(insideBody)).toEqual([]);
      });

      it("keeps its edges behind the ear line", () => {
        expect(Math.max(...points.map((p) => p.z))).toBeLessThan(0);
      });

      it("leaves no gap to see through from behind", () => {
        const views: Array<string> = [];

        for (const [azimuth, elevation] of REAR_VIEWS) {
          const holes = holesSeenFrom(
            avatar({ headwear }),
            (azimuth * Math.PI) / 180,
            (elevation * Math.PI) / 180,
          );

          if (holes > 0) {
            views.push(`${azimuth}° around, ${elevation}° up: ${holes}`);
          }
        }

        expect(views).toEqual([]);
      }, 60_000);
    });
  }

  for (const brimmed of ["cap", "wizard"] as const) {
    it(`stays under the ${brimmed}, never through its brim or crown`, () => {
      const views: Array<string> = [];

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
          (azimuth * Math.PI) / 180,
          (elevation * Math.PI) / 180,
        ).filter(
          (names) => names[0] === "long-hair" && names.includes(brimmed),
        );

        if (through.length > 0) {
          views.push(`${azimuth}° around, ${elevation}° up: ${through.length}`);
        }
      }

      expect(views).toEqual([]);
    }, 60_000);
  }

  it("is not drawn on male figures", () => {
    for (const headwear of ["circlet", "cap", "wizard", "bare"] as const) {
      expect(longHair(avatar({ body: "male", headwear }))).toEqual([]);
    }
  });
});
