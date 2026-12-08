import { Color, type Mesh, Texture, Vector3 } from "three";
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

function longHair(look: Avatar): Array<Mesh> {
  const built = figure(palette, look, new BlankEmblems(new Bin()));
  const found: Array<Mesh> = [];

  built.group.updateMatrixWorld(true);
  built.group.traverse((node) => {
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

describe("long hair", () => {
  for (const headwear of ["circlet", "cap", "bare"] as const) {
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

      it("is wider than the head at its top", () => {
        const top = Math.max(...points.map((p) => p.y));
        const ring = points.filter((p) => top - p.y < 0.001);
        const width = Math.max(...ring.map((p) => Math.hypot(p.x, p.z)));

        expect(width).toBeGreaterThan(HEAD.radius);
      });
    });
  }

  it("is not drawn on male figures", () => {
    for (const headwear of ["circlet", "cap", "bare"] as const) {
      expect(longHair(avatar({ body: "male", headwear }))).toEqual([]);
    }
  });
});
