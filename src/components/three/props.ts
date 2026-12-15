import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  PointLight,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  type Animated,
  type Bin,
  flame,
  flicker,
  glowSprite,
  glowTexture,
  motes,
  noise2,
  seededRandom,
} from "./kit";
import { Model } from "./model";
import { isMesh, isStandardMaterial } from "./guards";
import type { Palette } from "./palette";

export function standard(
  bin: Bin,
  color: Color,
  extra: Partial<{
    roughness: number;
    flat: boolean;
    emissive: Color;
    emissiveIntensity: number;
    vertexColors: boolean;
  }> = {},
): MeshStandardMaterial {
  return bin.add(
    new MeshStandardMaterial({
      color,
      roughness: extra.roughness ?? 0.92,
      metalness: 0,
      flatShading: extra.flat ?? true,
      vertexColors: extra.vertexColors ?? false,
      emissive: extra.emissive ?? new Color(0, 0, 0),
      emissiveIntensity: extra.emissiveIntensity ?? 1,
    }),
  );
}

export function jitter(
  geometry: BufferGeometry,
  amount: number,
  seed: number,
): BufferGeometry {
  const pos = geometry.getAttribute("position");
  const random = seededRandom(seed);
  const moved = new Map<string, [number, number, number]>();

  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let d = moved.get(key);

    if (!d) {
      d = [
        (random() - 0.5) * amount,
        (random() - 0.5) * amount,
        (random() - 0.5) * amount,
      ];
      moved.set(key, d);
    }

    pos.setXYZ(i, pos.getX(i) + d[0], pos.getY(i) + d[1], pos.getZ(i) + d[2]);
  }

  geometry.computeVertexNormals();

  return geometry;
}

export function wavePennants(root: Group, time: number): void {
  root.traverse((node) => {
    if (node.name !== "pennant") {
      return;
    }

    if (!isMesh(node)) {
      return;
    }

    const mesh = node;
    const pos = mesh.geometry.getAttribute("position");

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);

      pos.setZ(i, Math.sin(time * 4 - x * 6) * 0.08 * x);
    }

    pos.needsUpdate = true;
  });
}

const STONE_GLOW = 0.28;
const FOOTING = 0.3;

export class Castle extends Group {
  private readonly stone: MeshStandardMaterial;
  private readonly glows: ReadonlyArray<{
    material: MeshBasicMaterial;
    base: Color;
  }>;

  constructor(
    stone: MeshStandardMaterial,
    glows: ReadonlyArray<MeshBasicMaterial>,
  ) {
    super();
    this.stone = stone;
    this.glows = glows.map((material) => ({
      material,
      base: material.color.clone(),
    }));
  }

  dim(level: number): void {
    this.stone.emissiveIntensity = STONE_GLOW * level;

    for (const { material, base } of this.glows) {
      material.color.copy(base).multiplyScalar(level);
    }
  }
}

export function castle(bin: Bin, p: Palette, tone: Color, seed = 3): Castle {
  const random = seededRandom(seed);
  const stone = standard(bin, tone, {
    emissive: tone,
    emissiveIntensity: STONE_GLOW,
  });
  const roofMat = standard(bin, p["hill-4"]);
  const lit = bin.add(
    new MeshBasicMaterial({ color: p.window.clone().multiplyScalar(1.85) }),
  );
  const fabric = bin.add(
    new MeshBasicMaterial({ color: p["cloud-edge"], side: DoubleSide }),
  );
  const group = new Castle(stone, [lit, fabric]);
  const model = new Model();

  const box = (w: number, h: number, d: number, x: number, z: number) => {
    model.add(
      stone,
      new BoxGeometry(w, h + FOOTING, d),
      x,
      (h - FOOTING) / 2,
      z,
    );

    for (let i = -w / 2 + 0.1; i <= w / 2 - 0.1; i += 0.36) {
      for (const dz of [-d / 2 + 0.08, d / 2 - 0.08]) {
        model.add(
          stone,
          new BoxGeometry(0.16, 0.18, 0.16),
          x + i,
          h + 0.09,
          z + dz,
        );
      }
    }

    for (let i = -w / 2 + 0.22; i < w / 2; i += 0.32) {
      if (random() > 0.27) {
        model.add(
          lit,
          new PlaneGeometry(0.09, 0.18),
          x + i,
          h - 0.32,
          z + d / 2 + 0.02,
        );
      }
    }
  };

  const tower = (r: number, h: number, x: number, z: number) => {
    model.add(
      stone,
      new CylinderGeometry(r, r * 1.08, h + FOOTING, 14),
      x,
      (h - FOOTING) / 2,
      z,
    );

    for (const offset of [0.56, 0.94, 1]) {
      model.add(
        roofMat,
        new CylinderGeometry(r * 1.16, r * 1.08, 0.08, 14),
        x,
        h * offset,
        z,
      );
    }

    model.add(
      roofMat,
      new ConeGeometry(r * 1.3, r * 3.5, 14),
      x,
      h + r * 1.75,
      z,
    );
    model.add(
      stone,
      new CylinderGeometry(0.014, 0.02, 0.5, 5),
      x,
      h + r * 3.5 + 0.25,
      z,
    );
    const flag = new Mesh(bin.add(new PlaneGeometry(0.45, 0.15, 5, 1)), fabric);

    flag.geometry.translate(0.225, 0, 0);
    flag.position.set(x, h + r * 3.5 + 0.42, z);
    flag.name = "pennant";
    group.add(flag);

    for (let i = 0; i < 9; i++) {
      if (random() < 0.23) {
        continue;
      }

      const a = ((i % 3) - 1) * 0.78;
      const y = h * (0.4 + Math.floor(i / 3) * 0.21);
      const wx = x + Math.sin(a) * r * 1.067;
      const wz = z + Math.cos(a) * r * 1.067;

      model.add(lit, new PlaneGeometry(0.078, 0.18).rotateY(a), wx, y, wz);
      model.oval(lit, [wx, y + 0.084, wz], [0.039, 0.045, 0.039], 0, 0, 6);
    }
  };

  box(3.2, 1.3, 1.6, 0, 0);
  box(1.3, 3.0, 1.3, 0.2, -0.1);
  tower(0.42, 2.2, -1.75, 0.6);
  tower(0.42, 2.0, 1.75, 0.6);
  tower(0.5, 3.6, -0.9, -0.5);
  tower(0.36, 4.2, 0.9, -0.6);
  tower(0.24, 3.35, 1.38, -0.4);
  tower(0.23, 2.85, -1.37, 0.1);
  tower(0.3, 3.82, -0.28, -0.8);
  model.add(lit, new PlaneGeometry(0.36, 0.39), 0, 0.195, 0.818);
  model.oval(lit, [0, 0.39, 0.818], [0.18, 0.18, 0.04]);
  group.add(model.finish(bin));

  return group;
}

interface Campfire extends Animated {
  light: PointLight;
}

export function campfire(
  bin: Bin,
  p: Palette,
  options: { scale?: number; embers?: number; seed?: number } = {},
): Campfire {
  const scale = options.scale ?? 1;
  const group = new Group();
  const stoneMat = standard(bin, p.stone);
  const shadeMat = standard(bin, p["stone-shade"]);
  const rock = bin.add(new DodecahedronGeometry(0.18, 0));

  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const m = new Mesh(rock, i % 3 === 0 ? shadeMat : stoneMat);

    m.position.set(Math.cos(a) * 0.62, 0.06, Math.sin(a) * 0.62);
    m.scale.set(1.2, 0.7, 1);
    m.rotation.set(i, i * 2, 0);
    group.add(m);
  }

  const logMat = standard(bin, p.log);
  const endMat = standard(bin, p["log-end"], {
    emissive: p["fire-outer"],
    emissiveIntensity: 0.35,
  });
  const logGeo = bin.add(new CylinderGeometry(0.09, 0.1, 1.1, 7));

  for (const [ry, tilt] of [
    [0.4, 0.25],
    [-0.5, 0.3],
    [1.9, 0.28],
  ] as const) {
    const log = new Mesh(logGeo, [logMat, endMat, endMat]);

    log.rotation.set(Math.PI / 2 - tilt, 0, 0);
    const holder = new Group();

    holder.rotation.y = ry;
    holder.add(log);
    log.position.y = 0.16;
    group.add(holder);
  }

  const fire = flame(bin, p, 0.9);

  fire.object.position.y = 0.05;
  group.add(fire.object);
  const glow = glowSprite(
    bin,
    glowTexture(bin, 2.6),
    p["fire-glow"],
    4.2,
    0.55,
  );

  glow.position.y = 0.6;
  group.add(glow);
  const light = new PointLight(p["fire-glow"], 14, 0, 2);

  light.position.y = 0.9;
  group.add(light);
  const embers = motes(bin, {
    count: options.embers ?? 50,
    seed: options.seed ?? 11,
    color: p["fire-mid"],
    altColor: p["fire-outer"],
    origin: new Vector3(0, 0.5, 0),
    spread: new Vector3(0.35, 0.15, 0.35),
    rise: 0.9,
    life: 3.2,
    size: 1.1,
    wander: 0.25,
  });

  group.add(embers.object);
  group.scale.setScalar(scale);
  const baseIntensity = light.intensity;

  return {
    object: group,
    light,
    update(time, dt, camera) {
      fire.update(time, dt, camera);
      embers.update(time, dt, camera);
      const f = flicker(time, options.seed ?? 0);

      light.intensity = baseIntensity * f * scale * scale;
      glow.material.opacity = 0.28 + (f - 1) * 0.8;
    },
  };
}

export function rock(
  bin: Bin,
  mat: MeshStandardMaterial,
  size: number,
  seed: number,
): Mesh {
  const g = jitter(new IcosahedronGeometry(size, 1), size * 0.45, seed);

  return new Mesh(bin.add(g), mat);
}

export function mergeBackdrop(
  bin: Bin,
  parent: Object3D,
  meshes: ReadonlyArray<Mesh>,
): void {
  const painted = standard(bin, new Color(1, 1, 1), { vertexColors: true });
  const paintable: Array<BufferGeometry> = [];
  const groups = new Map<Material, Array<BufferGeometry>>();

  for (const mesh of meshes) {
    const material = mesh.material;

    if (Array.isArray(material)) {
      throw new Error("A backdrop mesh has more than one material");
    }

    if (sharesLight(material, painted)) {
      paintable.push(paint(placed(mesh), material));
      continue;
    }

    const parts = groups.get(material) ?? [];

    parts.push(placed(mesh));
    groups.set(material, parts);
  }

  mergeParts(bin, parent, painted, paintable);

  for (const [material, parts] of groups) {
    mergeParts(bin, parent, material, parts);
  }
}

function sharesLight(
  material: Material,
  painted: MeshStandardMaterial,
): material is MeshStandardMaterial {
  return (
    isStandardMaterial(material) &&
    material.map === null &&
    material.flatShading === painted.flatShading &&
    material.roughness === painted.roughness &&
    material.metalness === painted.metalness &&
    material.emissive.equals(painted.emissive) &&
    material.side === painted.side &&
    material.fog === painted.fog &&
    !material.transparent
  );
}

function placed(mesh: Mesh): BufferGeometry {
  mesh.updateWorldMatrix(true, false);
  const part = mesh.geometry.index
    ? mesh.geometry.toNonIndexed()
    : mesh.geometry.clone();

  mesh.removeFromParent();

  return part.applyMatrix4(mesh.matrixWorld);
}

function paint(
  part: BufferGeometry,
  material: MeshStandardMaterial,
): BufferGeometry {
  const count = part.getAttribute("position").count;
  const own = material.vertexColors ? part.getAttribute("color") : undefined;
  const tint = material.color;
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    colors.set(
      [
        (own ? own.getX(i) : 1) * tint.r,
        (own ? own.getY(i) : 1) * tint.g,
        (own ? own.getZ(i) : 1) * tint.b,
      ],
      i * 3,
    );
  }

  for (const name of Object.keys(part.attributes)) {
    if (name !== "position" && name !== "normal") {
      part.deleteAttribute(name);
    }
  }

  return part.setAttribute("color", new BufferAttribute(colors, 3));
}

function mergeParts(
  bin: Bin,
  parent: Object3D,
  material: Material,
  parts: ReadonlyArray<BufferGeometry>,
): void {
  if (parts.length === 0) {
    return;
  }

  const merged = mergeGeometries([...parts]);

  for (const part of parts) {
    part.dispose();
  }

  if (!merged) {
    throw new Error("The backdrop parts do not merge");
  }

  parent.add(new Mesh(bin.add(merged), material));
}

export { noise2 };
