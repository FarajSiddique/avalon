import {
  BoxGeometry,
  type CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { isMesh } from "../guards";
import type { Bin } from "../kit";
import { Model } from "../model";
import type { Palette } from "../palette";
import { standard } from "../props";
import type { SceneSettings, TableStyle } from "../scene-settings";
import { tablePattern } from "./table-patterns";

const turn = 2 * Math.PI;
const SUNK = -0.05;

export const PLINTH_RADIUS = 4.25;
export const WAYSTONE_RING = 6.62;
export const WAYSTONE_DEPTH = 0.7;

export function roundTable(bin: Bin, p: Palette, lite: boolean) {
  const model = new Model();
  const stone = standard(bin, p.stone, { flat: false });
  const shade = standard(bin, p["stone-shade"], { flat: false });
  const dark = standard(bin, p.trunk);
  const hearth = standard(bin, p["ground-dark"]);
  const segments = lite ? 48 : 96;
  const brass = standard(bin, p.gold, {
    roughness: 0.42,
    flat: false,
    emissive: p.gold,
    emissiveIntensity: 0.15,
  });

  model.turned(
    shade,
    [
      [0, -0.15],
      [PLINTH_RADIUS, -0.15],
      [PLINTH_RADIUS, 0.04],
      [4.13, 0.16],
      [3.72, 0.16],
      [3.52, 0.32],
      [3.42, 0.83],
      [0, 0.83],
    ],
    segments,
  );
  model.turned(
    stone,
    [
      [0, 0.76],
      [3.51, 0.76],
      [3.69, 0.89],
      [3.69, 1.045],
      [3.59, 1.1],
      [0, 1.1],
    ],
    segments,
  );
  model.turned(
    dark,
    [
      [3.52, 0.295],
      [3.55, 0.34],
      [3.55, 0.75],
      [3.5, 0.8],
    ],
    segments,
  );

  for (let i = 0; i < 40; i++) {
    const a = (i * turn) / 40;

    model.add(
      i % 2 ? stone : shade,
      new CylinderGeometry(
        3.61,
        3.63,
        0.35,
        4,
        1,
        true,
        a + 0.008,
        turn / 40 - 0.016,
      ),
      0,
      0.55,
    );
    model.oval(
      brass,
      [Math.sin(a) * 3.62, 0.55, Math.cos(a) * 3.62],
      [0.072, 0.093, 0.072],
      0,
      0,
      lite ? 6 : 8,
    );
  }

  for (const [r, y] of [
    [4.12, 0.16],
    [3.66, 0.34],
    [3.66, 0.76],
    [3.71, 0.96],
    [3.63, 1.067],
    [1.18, 1.116],
  ] as const) {
    model.turned(
      brass,
      [
        [r - 0.06, y - 0.047],
        [r, y - 0.022],
        [r, y + 0.014],
        [r - 0.036, y + 0.033],
      ],
      segments,
    );
  }

  model.turned(
    hearth,
    [
      [0, 1.11],
      [1.15, 1.11],
      [1.15, 1.12],
      [0, 1.12],
    ],
    segments,
  );
  const group = model.finish(bin);
  const surface = bin.add(new MeshStandardMaterial({ roughness: 0.76 }));
  const disc = new Mesh(bin.add(new CircleGeometry(3.59, segments)), surface);

  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 1.105;
  group.add(disc);

  const maps = new Map<TableStyle, CanvasTexture>();
  const finishes = {
    Starfall: { metal: p.gold, stone: p.stone, shade: p["stone-shade"] },
    Moonwell: {
      metal: p["star-blue"],
      stone: p["hill-2"],
      shade: p["sky-mid"],
    },
    Briarwood: {
      metal: p["skin-gilded"],
      stone: p["skin-umber"],
      shade: p["ground-lit-1"],
    },
  };

  function tune(settings: SceneSettings) {
    const finish = finishes[settings.table];
    let map = maps.get(settings.table);

    if (!map) {
      map = tablePattern(bin, p, lite, settings.table);
      maps.set(settings.table, map);
    }

    if (!surface.map) {
      surface.needsUpdate = true;
    }

    surface.map = surface.emissiveMap = map;
    surface.color.setScalar(settings.tone);
    surface.emissive.copy(finish.metal);
    surface.emissiveIntensity = 0.16 * settings.inlay ** 2;
    surface.roughness = 1 - settings.polish * 0.95;
    brass.color.copy(finish.metal).multiplyScalar(settings.brass);
    brass.emissive.copy(finish.metal);
    brass.emissiveIntensity = settings.brass * 0.22;
    stone.color.copy(finish.stone);
    shade.color.copy(finish.shade);

    return finish.metal;
  }

  return { group, tune };
}

export function waystone(bin: Bin, p: Palette) {
  const model = new Model();
  const stone = standard(bin, p.stone);
  const shade = standard(bin, p["stone-shade"]);
  const metal = standard(bin, p.gold.clone().multiplyScalar(0.6), {
    emissive: p.gold,
    emissiveIntensity: 0.09,
  });

  model.turned(
    stone,
    [
      [0, 0],
      [0.71, 0],
      [0.62, 0.76],
      [0.53, 0.88],
      [0, 1],
    ],
    8,
    1,
    0.6,
  );
  model.turned(
    shade,
    [
      [0, 0],
      [0.8, 0],
      [0.8, 0.12],
      [0.69, 0.19],
    ],
    8,
    1,
    0.61,
  );
  model.turned(
    shade,
    [
      [0.633, 0.76],
      [0.67, 0.78],
      [0.56, 0.9],
      [0, 1.02],
    ],
    8,
    1,
    0.61,
  );
  model.turned(
    metal,
    [
      [0.638, 0.746],
      [0.644, 0.76],
      [0.635, 0.773],
    ],
    8,
    1,
    0.61,
  );

  for (const side of [-1, 1]) {
    model.add(shade, new BoxGeometry(0.08, 0.56, 0.51), side * 0.46, 0.47, 0);
    model.oval(metal, [0, 0.884, side * 0.316], [0.062, 0.036, 0.036], 0, 0, 8);
  }

  const carved = model.finish(bin);

  for (const part of carved.children.filter(isMesh)) {
    part.geometry.scale(1, 1, WAYSTONE_DEPTH);
  }

  return carved;
}

export function waystoneRing(bin: Bin, p: Palette, count: number) {
  const group = new Group();
  const parts = waystone(bin, p)
    .children.filter(isMesh)
    .map((part) => {
      const many = bin.add(
        new InstancedMesh(part.geometry, part.material, count),
      );

      many.frustumCulled = false;
      group.add(many);

      return many;
    });

  const stand = new Matrix4();

  function place(index: number, seat: Matrix4, height: number) {
    stand.makeScale(1, height, 1).setPosition(0, SUNK, 0).premultiply(seat);

    for (const part of parts) {
      part.setMatrixAt(index, stand);
      part.instanceMatrix.needsUpdate = true;
    }
  }

  return { group, place };
}

export function runeFaces(size: number, depth: number) {
  const front = new PlaneGeometry(size, size).translate(0, 0, depth);
  const back = new PlaneGeometry(size, size)
    .rotateY(Math.PI)
    .translate(0, 0, -depth);
  const both = mergeGeometries([front, back]);

  front.dispose();
  back.dispose();

  if (!both) {
    throw new Error("The rune faces do not merge");
  }

  return both;
}
