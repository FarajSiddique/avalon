import {
  type Color,
  DoubleSide,
  type Group,
  LatheGeometry,
  Mesh,
  type MeshStandardMaterial,
  PlaneGeometry,
  Vector2,
} from "three";
import type { Avatar, Body } from "@/shared/avatar";
import { bufferAttribute, isMesh } from "./guards";
import type { Bin } from "./kit";
import { Model } from "./model";
import type { Palette } from "./palette";
import { standard } from "./props";

type Point = [number, number, number];

const ROUND = 20;
const CAPE_COLUMNS = 32;
const CAPE_ROWS = 10;

export const NECKLINE = 1.2;
export const HEAD_SHAPE = {
  center: [0, 1.338, 0.014] as Point,
  radii: [0.227, 0.242, 0.208] as Point,
};
export const MANTLE_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.14, 0.995],
  [0.28, 1.018],
  [0.255, 1.09],
  [0.19, 1.145],
  [0.12, 1.14],
];
export const MANTLE_DEPTH = 0.9;
export const TORSO_DEPTH = 0.88;
export const SHOULDER_PAD = {
  x: 0.265,
  y: 0.984,
  radii: [0.164, 0.117, 0.188] as Point,
  tilt: 0.36,
};
export const NECK = { from: 1.02, to: 1.19, radius: 0.11 };
export const LONG_HAIR_Z = HEAD_SHAPE.center[2];

const LONG_HAIR_FALL: ReadonlyArray<readonly [number, number]> = [
  [0.255, 1.3],
  [0.25, 1.2],
  [0.26, 1.13],
];
const LONG_HAIR_OVER_CROWN = [[0.215, 1.47], [0.245, 1.38], ...LONG_HAIR_FALL];
const LONG_HAIR_UNDER_BRIM = [[0.235, 1.4], ...LONG_HAIR_FALL];

export function breadthOf(body: Body): number {
  return body === "male" ? 1.1 : 0.95;
}

export function torsoProfile(body: Body): Array<[number, number]> {
  return [
    [0, 0.32],
    [body === "male" ? 0.28 : 0.33, 0.32],
    [0.205, 0.64],
    [0.23, 0.85],
    [0.27, 0.99],
    [0.14, 1.1],
    [0, 1.1],
  ];
}

function mantleTone(cloth: Color): Color {
  const lifted = cloth.clone().multiplyScalar(1.45);

  return Math.max(lifted.r, lifted.g, lifted.b) > 1
    ? cloth.clone().multiplyScalar(0.8)
    : lifted;
}

function named(group: Group, name: string, materials: ReadonlyArray<unknown>) {
  group.traverse((node) => {
    if (isMesh(node) && materials.includes(node.material)) {
      node.name = name;
    }
  });

  return group;
}

export interface Costume {
  body: Group;
  head: Group;
}

export function costume(
  bin: Bin,
  p: Palette,
  avatar: Avatar,
  cloth: Color,
  skin: MeshStandardMaterial,
): Costume {
  const model = new Model();
  const broad = avatar.body === "male";
  const w = breadthOf(avatar.body);
  const velvet = standard(bin, cloth, { flat: false });
  const lining = standard(bin, cloth.clone().multiplyScalar(0.38), {
    flat: false,
  });
  const mantle = standard(bin, mantleTone(cloth), { flat: false });
  const leather = standard(bin, p.trunk, { flat: false });
  const gold = standard(bin, p.gold, {
    flat: false,
    roughness: 0.38,
    emissive: p.gold,
    emissiveIntensity: 0.16,
  });
  const ink = standard(bin, p.outline, { flat: false });
  const shine = standard(bin, p.moon, {
    emissive: p.moon,
    emissiveIntensity: 0.45,
  });
  const hair = standard(
    bin,
    avatar.headwear === "circlet" ? p["log-end"] : p.trunk,
    { flat: false },
  );
  const nose = standard(bin, skin.color.clone().lerp(p["tent-stripe"], 0.15), {
    flat: false,
  });
  const mouth = standard(bin, p.trunk.clone().lerp(p["tent-stripe"], 0.15));
  const cheek = standard(bin, skin.color.clone().lerp(p["tent-stripe"], 0.38), {
    flat: false,
  });

  const cape = new PlaneGeometry(1, 1, CAPE_COLUMNS, CAPE_ROWS);
  const pos = bufferAttribute(cape, "position");

  const clothPoint = (u: number, v: number): Point => {
    const a = (u - 0.5) * (4.6 - 0.86 * v);
    const pleat = Math.cos(u * Math.PI * 16);
    const r = 0.225 + v * 0.26 + pleat * (0.009 + v * 0.025);

    return [
      Math.sin(a) * r * w,
      1.105 -
        v * (1.02 - 0.025 * pleat - 0.13 * Math.pow(Math.abs(2 * u - 1), 4)),
      -Math.cos(a) * r * 0.82 - 0.065 * v,
    ];
  };

  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      ...clothPoint(
        (i % (CAPE_COLUMNS + 1)) / CAPE_COLUMNS,
        Math.floor(i / (CAPE_COLUMNS + 1)) / CAPE_ROWS,
      ),
    );
  }

  cape.computeVertexNormals();
  lining.side = DoubleSide;
  model.add(lining, cape);
  model.cord(
    gold,
    0.012,
    Array.from({ length: 17 }, (_, i) => clothPoint(i / 16, 0.96)),
  );
  model.turned(velvet, torsoProfile(avatar.body), ROUND, w, TORSO_DEPTH);
  model.turned(
    gold,
    [
      [0.002, 0.34],
      [broad ? 0.282 : 0.33, 0.34],
      [broad ? 0.28 : 0.326, 0.36],
    ],
    ROUND,
    w,
    0.89,
  );
  model.turned(
    leather,
    [
      [0.21, 0.59],
      [0.228, 0.6],
      [0.214, 0.68],
      [0.2, 0.69],
    ],
    ROUND - 4,
    w,
    0.91,
  );
  model.oval(gold, [0, 0.643, 0.205], [0.066, 0.055, 0.017]);
  model.oval(leather, [0, 0.643, 0.221], [0.04, 0.032, 0.01], 0, 0, 8);
  model.taper(
    skin,
    [0, NECK.from, 0],
    [0, NECK.to, 0],
    NECK.radius - 0.01,
    NECK.radius,
  );
  model.turned(
    mantle,
    MANTLE_PROFILE.map(([r, y]) => [r, y]),
    ROUND,
    w,
    MANTLE_DEPTH,
  );
  model.turned(
    gold,
    [
      [0.267, 1.018],
      [0.285, 1.027],
      [0.28, 1.042],
    ],
    ROUND,
    w,
    0.91,
  );

  for (const side of [-1, 1]) {
    const x = side * w;

    model.taper(ink, [x * 0.13, 0.1, 0], [x * 0.105, 0.5, 0], 0.085, 0.104);
    model.oval(leather, [x * 0.13, 0.08, 0.06], [0.11, 0.087, 0.158]);
    model.taper(
      leather,
      [x * 0.13, 0.08, 0],
      [x * 0.126, 0.26, 0],
      0.093,
      0.11,
    );
    model.taper(gold, [x * 0.126, 0.24, 0], [x * 0.126, 0.26, 0], 0.113, 0.114);
    model.taper(
      velvet,
      [x * 0.32, 0.7, 0.058],
      [x * 0.252, 0.981, 0],
      0.103,
      0.131,
    );
    model.oval(
      mantle,
      [x * SHOULDER_PAD.x, SHOULDER_PAD.y, 0],
      SHOULDER_PAD.radii,
      -side * SHOULDER_PAD.tilt,
    );
    model.oval(gold, [x * 0.28, 0.943, 0], [0.162, 0.065, 0.192], -side * 0.36);
    model.oval(velvet, [x * 0.325, 0.717, 0.09], [0.106, 0.109, 0.12]);
    model.taper(
      leather,
      [x * 0.327, 0.714, 0.1],
      [x * 0.229, 0.749, 0.311],
      0.106,
      0.08,
    );
    model.taper(
      gold,
      [x * 0.25, 0.743, 0.265],
      [x * 0.238, 0.747, 0.296],
      0.093,
      0.09,
    );
    model.oval(
      skin,
      [x * 0.209, 0.75, 0.338],
      [0.081, 0.074, 0.094],
      -side * 0.4,
    );
    model.oval(skin, [x * 0.162, 0.79, 0.354], [0.04, 0.044, 0.057], 0, 0, 8);
    model.cord(gold, 0.011, [
      [x * 0.255, 1.052, 0.117],
      [x * 0.147, 1.008, 0.214],
      [0, 0.974, 0.236],
    ]);
    model.oval(gold, [x * 0.19, 1.025, 0.191], [0.036, 0.036, 0.022], 0, 0, 8);
    model.cord(gold, 0.009, [
      clothPoint(side > 0 ? 1 : 0, 0.23),
      clothPoint(side > 0 ? 1 : 0, 0.62),
      clothPoint(side > 0 ? 1 : 0, 1),
    ]);
  }

  const body = model.finish(bin);
  const portrait = new Model();
  const long =
    !broad && avatar.headwear !== "hood" && avatar.headwear !== "helm";

  portrait.oval(skin, HEAD_SHAPE.center, HEAD_SHAPE.radii, 0, 0, 22);

  for (const side of [-1, 1]) {
    portrait.oval(skin, [side * 0.222, 1.32, 0.003], [0.049, 0.065, 0.046]);
    portrait.oval(
      ink,
      [side * 0.083, 1.342, 0.207],
      [0.025, 0.037, 0.016],
      0,
      0,
      8,
    );
    portrait.oval(
      shine,
      [side * 0.083 - 0.006, 1.355, 0.222],
      [0.008, 0.009, 0.005],
      0,
      0,
      8,
    );
    portrait.cord(hair, 0.009, [
      [side * 0.046, 1.4, 0.212],
      [side * 0.086, 1.412, 0.201],
      [side * 0.122, 1.4, 0.184],
    ]);
    portrait.oval(
      cheek,
      [side * 0.122, 1.286, 0.179],
      [0.03, 0.015, 0.009],
      0,
      0,
      8,
    );
  }

  portrait.oval(nose, [0, 1.299, 0.22], [0.024, 0.023, 0.024], 0, 0, 8);
  portrait.cord(mouth, 0.006, [
    [-0.044, 1.255, 0.206],
    [0, 1.242, 0.207],
    [0.044, 1.255, 0.206],
  ]);
  portrait.oval(hair, [0, 1.394, -0.055], [0.242, 0.221, 0.214], 0, 0, 16);

  for (const side of [-1, 1]) {
    portrait.oval(
      hair,
      [side * 0.196, 1.417, 0.073],
      [0.051, 0.126, 0.074],
      side * 0.24,
    );

    if (long) {
      portrait.oval(
        hair,
        [side * 0.215, 1.27, 0.071],
        [0.05, 0.166, 0.054],
        -side * 0.08,
      );
      portrait.oval(
        gold,
        [side * 0.202, 1.166, 0.073],
        [0.045, 0.018, 0.049],
        0,
        0,
        8,
      );
    }
  }

  const hats: Array<Group> = [];

  if (avatar.headwear === "hood") {
    portrait.oval(velvet, [0, 1.362, -0.078], [0.301, 0.324, 0.272], 0, 0, 16);
    portrait.oval(lining, [0, 1.348, 0.01], [0.269, 0.28, 0.18], 0, 0, 16);
    const opening: Array<Point> = [
      [0, 1.611, 0.167],
      [0.174, 1.543, 0.145],
      [0.257, 1.386, 0.114],
      [0.217, 1.196, 0.13],
      [0, 1.106, 0.146],
      [-0.217, 1.196, 0.13],
      [-0.257, 1.386, 0.114],
      [-0.174, 1.543, 0.145],
    ];

    portrait.cord(mantle, 0.049, opening, true);
    portrait.cord(
      gold,
      0.01,
      opening.map(([x, y, z]) => [x, y, z + 0.048]),
      true,
    );
    portrait.taper(
      velvet,
      [0, 1.533, -0.125],
      [0, 1.672, -0.414],
      0.144,
      0.017,
    );
  } else if (avatar.headwear === "helm") {
    const steel = standard(bin, p.steel.clone().lerp(p.stone, 0.6), {
      flat: false,
      roughness: 0.34,
    });

    portrait.turned(
      steel,
      [
        [0.265, 1.415],
        [0.268, 1.49],
        [0.234, 1.582],
        [0.15, 1.649],
        [0.045, 1.69],
        [0, 1.694],
      ],
      ROUND,
    );
    portrait.turned(
      gold,
      [
        [0.267, 1.413],
        [0.274, 1.424],
        [0.271, 1.449],
      ],
      ROUND,
    );

    for (const side of [-1, 1]) {
      portrait.oval(
        steel,
        [side * 0.229, 1.321, 0.042],
        [0.056, 0.174, 0.137],
        side * 0.08,
      );
      portrait.oval(
        gold,
        [side * 0.276, 1.355, 0.06],
        [0.016, 0.044, 0.044],
        0,
        0,
        8,
      );
    }

    portrait.cord(gold, 0.018, [
      [0, 1.425, 0.27],
      [0, 1.572, 0.238],
      [0, 1.694, 0],
      [0, 1.572, -0.238],
      [0, 1.425, -0.27],
    ]);
    portrait.oval(mantle, [0, 1.709, -0.104], [0.054, 0.083, 0.22], 0, 0.19);
  } else {
    portrait.oval(hair, [-0.074, 1.497, 0.124], [0.172, 0.078, 0.088], 0.37);
    portrait.oval(hair, [0.132, 1.486, 0.112], [0.105, 0.066, 0.085], -0.59);

    if (avatar.headwear === "circlet") {
      portrait.turned(
        gold,
        [
          [0.243, 1.449],
          [0.252, 1.467],
          [0.245, 1.49],
        ],
        ROUND,
      );

      for (const side of [-1, 1]) {
        portrait.cord(gold, 0.012, [
          [0, 1.432, 0.253],
          [0.124 * side, 1.501, 0.218],
          [0.232 * side, 1.511, 0.062],
        ]);
      }

      portrait.oval(gold, [0, 1.47, 0.25], [0.049, 0.066, 0.019]);
      portrait.oval(velvet, [0, 1.47, 0.267], [0.031, 0.048, 0.016], 0, 0, 8);
    } else if (avatar.headwear === "cap") {
      hats.push(cap(bin, velvet, mantle, gold, shine));
    } else if (avatar.headwear === "wizard") {
      hats.push(wizardHat(bin, p));
    }
  }

  const head = portrait.finish(bin);

  for (const hat of hats) {
    head.add(hat);
  }

  if (long) {
    const fall =
      avatar.headwear === "cap" || avatar.headwear === "wizard"
        ? LONG_HAIR_UNDER_BRIM
        : LONG_HAIR_OVER_CROWN;

    hair.side = DoubleSide;
    const strands = new Mesh(
      bin.add(
        new LatheGeometry(
          fall.map(([r, y]) => new Vector2(r, y)),
          16,
          Math.PI * 0.55,
          Math.PI * 0.9,
        ),
      ),
      hair,
    );

    strands.name = "long-hair";
    strands.position.z = LONG_HAIR_Z;
    head.add(strands);
  }

  return { body, head };
}

function cap(
  bin: Bin,
  velvet: MeshStandardMaterial,
  mantle: MeshStandardMaterial,
  gold: MeshStandardMaterial,
  shine: MeshStandardMaterial,
): Group {
  const model = new Model();

  model.oval(velvet, [0, 1.505, 0], [0.328, 0.047, 0.302], -0.105, 0, 16);
  model.oval(
    mantle,
    [-0.042, 1.584, -0.022],
    [0.265, 0.128, 0.232],
    0.14,
    0,
    20,
  );
  model.oval(gold, [0.207, 1.554, 0.134], [0.046, 0.046, 0.03], 0, 0, 8);
  model.oval(shine, [0.277, 1.67, 0.061], [0.053, 0.177, 0.026], -0.53, -0.52);
  model.cord(gold, 0.008, [
    [0.208, 1.56, 0.163],
    [0.271, 1.672, 0.092],
    [0.352, 1.784, 0.012],
  ]);

  return named(model.finish(bin), "cap", [velvet, mantle]);
}

export const WIZARD_HAT = {
  at: [0, 1.5, -0.04] as Point,
  tilt: -0.12,
  brim: 0.34,
  crown: { base: 0.245, top: 0.12, height: 0.34 },
  droop: { length: 0.3, angle: 0.6 },
};

function wizardHat(bin: Bin, p: Palette): Group {
  const felt = standard(bin, p["log-end"], { flat: false });
  const model = new Model();
  const { brim, crown, droop } = WIZARD_HAT;
  const bend = crown.height;

  model.oval(felt, [0, 0, 0], [brim, 0.018, brim], 0, 0, 18);
  model.taper(felt, [0, 0, 0], [0, bend, 0], crown.base, crown.top, 14);
  model.oval(felt, [0, bend, 0], [crown.top, crown.top, crown.top], 0, 0, 12);
  model.taper(
    felt,
    [0, bend, 0],
    [
      0,
      bend + droop.length * Math.cos(droop.angle),
      -droop.length * Math.sin(droop.angle),
    ],
    crown.top,
    0.006,
    14,
  );

  const hat = named(model.finish(bin), "wizard", [felt]);

  hat.position.set(...WIZARD_HAT.at);
  hat.rotation.x = WIZARD_HAT.tilt;

  return hat;
}
