import {
  type BufferGeometry,
  Color,
  type InstancedMesh,
  type Material,
  Matrix4,
  Object3D as Node,
  type Mesh,
  type Object3D,
  Vector3,
} from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isMesh, isStandardMaterial } from "../guards";
import { Bin } from "../kit";
import type { Palette } from "../palette";
import {
  defaults,
  type SceneSettings,
  type TableStyle,
  tableStyles,
} from "../scene-settings";
import { roundTable, runeFaces, waystone, waystoneRing } from "./round-table";
import { tablePattern } from "./table-patterns";

type Call = [string, ...Array<unknown>];

const recorded: Array<Call> = [];
const canvases: Array<{ width: number; height: number }> = [];
const gradient = {
  addColorStop: (...args: Array<unknown>) => {
    recorded.push(["addColorStop", ...args]);
  },
};
const ctx = new Proxy(
  {},
  {
    get:
      (_, key) =>
      (...args: Array<unknown>) => {
        recorded.push([String(key), ...args]);

        return gradient;
      },
    set: (_, key, value) => {
      recorded.push([`=${String(key)}`, value]);

      return true;
    },
  },
);

function createElement() {
  const canvas = { width: 0, height: 0, getContext: () => ctx };

  canvases.push(canvas);

  return canvas;
}

const colours = new Map<string, Color>();

function tokenColour(name: string): Color {
  let hash = 7;

  for (const char of name) {
    hash = (hash * 31 + char.charCodeAt(0)) % 1000;
  }

  return new Color().setHSL(hash / 1000, 0.6, 0.5);
}

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in palette: each token reads as its own colour
const palette = new Proxy(
  {},
  {
    get: (_, key) => {
      const name = String(key);
      const found = colours.get(name) ?? tokenColour(name);

      colours.set(name, found);

      return found;
    },
  },
) as Palette;

interface Disposable {
  dispose(): void;
  addEventListener(type: "dispose", listener: () => void): void;
}

function isDisposable(item: unknown): item is Disposable {
  return (
    typeof item === "object" &&
    item !== null &&
    "dispose" in item &&
    "addEventListener" in item
  );
}

class CountingBin extends Bin {
  owned: Array<unknown> = [];

  override add<T extends { dispose(): void }>(item: T): T {
    this.owned.push(item);

    return super.add(item);
  }
}

beforeEach(() => {
  recorded.length = 0;
  canvases.length = 0;
  vi.stubGlobal("document", { createElement });
});

afterEach(() => vi.unstubAllGlobals());

function settings(changes: Partial<SceneSettings> = {}): SceneSettings {
  return { ...defaults, ...changes };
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

function materialOf(mesh: Mesh): Material {
  const material = mesh.material;

  if (Array.isArray(material)) {
    throw new Error("A table mesh has more than one material");
  }

  return material;
}

function surfaceOf(root: Object3D) {
  const surface = meshes(root)
    .map(materialOf)
    .find((material) => isStandardMaterial(material) && material.map);

  if (!surface || !isStandardMaterial(surface)) {
    throw new Error("The table has no patterned surface");
  }

  return surface;
}

function trimOf(root: Object3D, accent: Color) {
  const trim = meshes(root)
    .map(materialOf)
    .find(
      (material) =>
        isStandardMaterial(material) &&
        !material.map &&
        material.emissive.equals(accent),
    );

  if (!trim || !isStandardMaterial(trim)) {
    throw new Error("The table has no metal trim");
  }

  return trim;
}

function geometryIds(root: Object3D): Array<string> {
  return meshes(root).map((mesh) => mesh.geometry.uuid);
}

function vertices(root: Object3D): Array<Vector3> {
  const out: Array<Vector3> = [];

  root.updateMatrixWorld(true);

  for (const mesh of meshes(root)) {
    const geometry: BufferGeometry = mesh.geometry;
    const position = geometry.getAttribute("position");

    for (let i = 0; i < position.count; i++) {
      out.push(
        new Vector3()
          .fromBufferAttribute(position, i)
          .applyMatrix4(mesh.matrixWorld),
      );
    }
  }

  return out;
}

function tallest(points: Array<Vector3>, from: number, to: number): number {
  let top = -Infinity;

  for (const point of points) {
    const r = Math.hypot(point.x, point.z);

    if (r >= from && r < to) {
      top = Math.max(top, point.y);
    }
  }

  return top;
}

describe("the Round Table", () => {
  it("gives each finish its own surface map, trim metal, stonework and accent", () => {
    const table = roundTable(new Bin(), palette, false);
    const seen = new Map<
      TableStyle,
      { accent: string; map: string; trim: string; sides: string }
    >();

    for (const style of tableStyles) {
      const accent = table.tune(settings({ table: style }));
      const surface = surfaceOf(table.group);
      const sides = meshes(table.group)
        .map(materialOf)
        .filter((m) => isStandardMaterial(m) && !m.map && m !== surface)
        .map((m) => (isStandardMaterial(m) ? m.color.getHexString() : ""))
        .join();

      seen.set(style, {
        accent: accent.getHexString(),
        map: surface.map?.uuid ?? "",
        trim: trimOf(table.group, accent).color.getHexString(),
        sides,
      });
    }

    for (const key of ["accent", "map", "trim", "sides"] as const) {
      expect(new Set(tableStyles.map((s) => seen.get(s)?.[key])).size).toBe(3);
    }
  });

  it("switches finish without rebuilding geometry or growing resources after warm-up", () => {
    const bin = new CountingBin();
    const table = roundTable(bin, palette, false);
    const shape = geometryIds(table.group);

    for (const style of tableStyles) {
      table.tune(settings({ table: style }));
    }

    const warm = bin.owned.length;
    const maps = canvases.length;

    for (let i = 0; i < 30; i++) {
      table.tune(settings({ table: tableStyles[i % 3] ?? "Starfall" }));
    }

    expect(maps).toBe(3);
    expect(canvases).toHaveLength(3);
    expect(bin.owned).toHaveLength(warm);
    expect(geometryIds(table.group)).toEqual(shape);
  });

  it("paints only the finish it is asked for", () => {
    const table = roundTable(new Bin(), palette, false);

    table.tune(settings({ table: "Moonwell" }));
    table.tune(settings({ table: "Moonwell", tone: 0.5 }));

    expect(canvases).toHaveLength(1);
  });

  it("paints a smaller map on the low tier", () => {
    roundTable(new Bin(), palette, true).tune(settings());
    roundTable(new Bin(), palette, false).tune(settings());

    expect(canvases.map((c) => c.width)).toEqual([768, 1536]);
  });

  it.each([
    ["minimum", { tone: 0.35, polish: 0, brass: 0, inlay: 0 }],
    ["default", {}],
    ["maximum", { tone: 1.65, polish: 1, brass: 2, inlay: 2 }],
  ])("maps the %s sliders onto the materials", (_, changes) => {
    const table = roundTable(new Bin(), palette, false);
    const chosen = settings(changes);
    const accent = table.tune(chosen);
    const surface = surfaceOf(table.group);
    const trim = trimOf(table.group, accent);

    expect(surface.color.r).toBeCloseTo(chosen.tone);
    expect(surface.color.b).toBeCloseTo(chosen.tone);
    expect(surface.roughness).toBeCloseTo(1 - chosen.polish * 0.95);
    expect(surface.emissiveIntensity).toBeCloseTo(0.16 * chosen.inlay ** 2);
    expect(trim.emissiveIntensity).toBeCloseTo(chosen.brass * 0.22);
    expect(trim.color.r).toBeCloseTo(accent.r * chosen.brass);
  });

  it("turns trim and glow fully off at zero", () => {
    const table = roundTable(new Bin(), palette, false);
    const accent = table.tune(settings({ brass: 0, inlay: 0 }));

    expect(trimOf(table.group, accent).color.getHex()).toBe(0);
    expect(trimOf(table.group, accent).emissiveIntensity).toBe(0);
    expect(surfaceOf(table.group).emissiveIntensity).toBe(0);
  });

  it("sets each control from its value instead of compounding earlier ones", () => {
    const table = roundTable(new Bin(), palette, false);

    const read = () => {
      const surface = surfaceOf(table.group);

      return [
        surface.color.getHex(),
        surface.roughness,
        surface.emissiveIntensity,
      ];
    };

    table.tune(settings({ tone: 1.4, brass: 1.8, inlay: 1.5 }));
    const once = read();

    table.tune(settings({ tone: 1.4, brass: 1.8, inlay: 1.5 }));
    table.tune(settings({ tone: 1.4, brass: 1.8, inlay: 1.5 }));

    expect(read()).toEqual(once);
    expect(read()[0]).not.toBe(0);
  });

  it("flags the surface for a shader rebuild only when its first map arrives", () => {
    const table = roundTable(new Bin(), palette, false);
    const disc = meshes(table.group).find(
      (mesh) => mesh.geometry.type === "CircleGeometry",
    );
    const before = disc ? materialOf(disc).version : Infinity;

    table.tune(settings());
    const first = surfaceOf(table.group).version;

    table.tune(settings({ table: "Briarwood" }));

    expect(before).toBeLessThan(first);
    expect(surfaceOf(table.group).version).toBe(first);
  });

  it("keeps the play footprint, a flat card band and a clear hearth for the fire", () => {
    const points = vertices(roundTable(new Bin(), palette, false).group);
    let reach = 0;

    for (const point of points) {
      reach = Math.max(reach, Math.hypot(point.x, point.z));
    }

    expect(reach).toBeLessThanOrEqual(4.25 + 1e-6);
    expect(tallest(points, 3.4, 3.8)).toBeCloseTo(1.1, 1);
    expect(tallest(points, 1.25, 3.4)).toBeLessThan(1.11);
    expect(tallest(points, 0, 1.1)).toBeLessThanOrEqual(1.12 + 1e-6);
  });

  it("hands every texture, geometry and material to the Bin and disposes them", () => {
    const bin = new CountingBin();
    const table = roundTable(bin, palette, true);

    for (const style of tableStyles) {
      table.tune(settings({ table: style }));
    }

    const stone = waystone(bin, palette);
    const used = new Set<unknown>();

    for (const mesh of [...meshes(table.group), ...meshes(stone)]) {
      used.add(mesh.geometry);
      used.add(mesh.material);
    }

    const surface = surfaceOf(table.group);

    used.add(surface.map);

    for (const item of used) {
      expect(bin.owned).toContain(item);
    }

    let disposed = 0;
    const owned = bin.owned.filter(isDisposable);

    for (const item of owned) {
      item.addEventListener("dispose", () => {
        disposed++;
      });
    }

    bin.dispose();

    expect(owned.length).toBeGreaterThan(10);
    expect(disposed).toBe(owned.length);
  });

  it("builds a waystone that stands about one unit tall on the ground", () => {
    const points = vertices(waystone(new Bin(), palette));
    const low = Math.min(...points.map((p) => p.y));
    const high = Math.max(...points.map((p) => p.y));

    expect(low).toBeCloseTo(0, 5);
    expect(high).toBeGreaterThan(1);
    expect(high).toBeLessThan(1.05);
  });
});

function paint(style: TableStyle): string {
  recorded.length = 0;
  tablePattern(new Bin(), palette, true, style);

  return JSON.stringify(recorded);
}

describe("the waystone ring", () => {
  it("draws every seat's stone in one call per material, at that seat's height", () => {
    const bin = new CountingBin();
    const ring = waystoneRing(bin, palette, 10);
    const parts = ring.group.children.filter(
      (child): child is InstancedMesh => "isInstancedMesh" in child,
    );
    const seat = new Node();

    seat.position.set(0, 0, 6.4);
    seat.lookAt(0, 0, 0);
    seat.updateMatrix();
    ring.place(3, seat.matrix, 2);
    const placed = new Matrix4();
    const at = new Vector3();
    const scale = new Vector3();

    expect(parts).toHaveLength(waystone(new Bin(), palette).children.length);

    for (const part of parts) {
      expect(part.count).toBe(10);
      expect(bin.owned).toContain(part);
      part.getMatrixAt(3, placed);
      placed.decompose(at, new Node().quaternion, scale);
      expect(at.toArray()).toEqual([
        expect.closeTo(0),
        expect.closeTo(-0.05),
        expect.closeTo(6.4),
      ]);
      expect(scale.y).toBeCloseTo(2);
    }
  });

  it("carves a rune on both faces of the stone in one geometry", () => {
    const faces = runeFaces(0.56, 0.424);

    faces.computeBoundingBox();

    expect(faces.getAttribute("position").count).toBe(8);
    expect(faces.boundingBox?.min.z).toBeCloseTo(-0.424);
    expect(faces.boundingBox?.max.z).toBeCloseTo(0.424);
  });
});

describe("the table patterns", () => {
  it("draws the same finish identically every time", () => {
    for (const style of tableStyles) {
      expect(paint(style)).toBe(paint(style));
    }
  });

  it("draws a different motif for each finish, not just different colours", () => {
    const shapes = tableStyles.map((style) => {
      paint(style);

      return recorded
        .flatMap(([name]) => (name.startsWith("=") ? [] : [name]))
        .join();
    });

    expect(new Set(shapes).size).toBe(3);
  });
});
