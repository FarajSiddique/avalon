import {
  Color,
  Group,
  LatheGeometry,
  Mesh,
  type Object3D,
  PerspectiveCamera,
  Texture,
  Vector2,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import { BODIES, DEFAULT_AVATAR, type Avatar } from "@/shared/avatar";
import { EmblemTextures, figure } from "../avatar";
import { isMesh } from "../guards";
import { Bin, frameCamera } from "../kit";
import type { Palette } from "../palette";
import { defaults } from "../scene-settings";
import { HEAD, poseSeated, STAND, type Standing } from "../seating";
import type { Layout } from "../types";
import { PLINTH_RADIUS, WAYSTONE_RING } from "./round-table";
import {
  FigureExtents,
  PortraitTurn,
  makePose,
  type Pose,
  shotPose,
  type ShotInput,
} from "./table-shots";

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

const SEATED_SCALE = HEAD / 2.15;
const YOU_ANGLE = (7 / 10) * Math.PI * 2 + Math.PI / 10;

const TALLEST: Avatar = {
  ...DEFAULT_AVATAR,
  body: "female",
  headwear: "wizard",
};

function seat(look: Avatar, angle = YOU_ANGLE, id = "you"): Standing {
  const made = figure(palette, look, new BlankEmblems(new Bin()));
  const at = new Vector3(Math.cos(angle) * STAND, 0, Math.sin(angle) * STAND);

  made.group.position.copy(at);
  made.group.rotation.y = Math.atan2(-Math.cos(angle), -Math.sin(angle));
  made.group.scale.setScalar(SEATED_SCALE);
  made.group.updateMatrixWorld(true);

  return { id, isYou: id === "you", angle, at, arrive: 1, figure: made };
}

function layoutOf(width: number, height: number): Layout {
  return { width, height, aspect: width / height, wide: false };
}

function input(
  layout: Layout,
  standing: ReadonlyArray<Standing>,
  extents = new FigureExtents(),
  turn = new PortraitTurn(),
): ShotInput {
  return {
    layout,
    standing,
    teamIds: [],
    youAz: 0,
    cardCorners: [],
    time: 0,
    pointer: { x: 0, y: 0 },
    extents,
    turn,
  };
}

function cameraFor(pose: Pose, layout: Layout): PerspectiveCamera {
  const camera = new PerspectiveCamera();

  frameCamera(camera, layout, {
    fov: pose.fov,
    tallFov: pose.tallFov,
    shift: 0,
  });
  camera.position.set(
    Math.sin(pose.az) * pose.dist,
    pose.height,
    Math.cos(pose.az) * pose.dist,
  );
  camera.lookAt(pose.look);
  camera.updateMatrixWorld(true);

  return camera;
}

function screenBounds(root: Object3D, camera: PerspectiveCamera) {
  const bounds = { left: 1, right: -1, bottom: 1, top: -1 };
  const v = new Vector3();

  root.updateMatrixWorld(true);
  root.traverse((node) => {
    if (!isMesh(node)) {
      return;
    }

    const position = node.geometry.getAttribute("position");

    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i)
        .applyMatrix4(node.matrixWorld)
        .project(camera);
      bounds.left = Math.min(bounds.left, v.x);
      bounds.right = Math.max(bounds.right, v.x);
      bounds.bottom = Math.min(bounds.bottom, v.y);
      bounds.top = Math.max(bounds.top, v.y);
    }
  });

  return bounds;
}

function nearest(root: Object3D, from: Vector3): number {
  const v = new Vector3();
  let near = Infinity;

  root.traverse((node) => {
    if (!isMesh(node)) {
      return;
    }

    const position = node.geometry.getAttribute("position");

    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
      near = Math.min(near, v.distanceTo(from));
    }
  });

  return near;
}

function inFrame(root: Object3D, camera: PerspectiveCamera): boolean {
  const v = new Vector3();
  let seen = false;

  root.traverse((node) => {
    if (seen || !isMesh(node)) {
      return;
    }

    const position = node.geometry.getAttribute("position");

    for (let i = 0; i < position.count && !seen; i++) {
      v.fromBufferAttribute(position, i)
        .applyMatrix4(node.matrixWorld)
        .project(camera);
      seen = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
    }
  });

  return seen;
}

const seatAngle = (seat: number) => (seat / 10) * Math.PI * 2 + Math.PI / 10;

const FRAME = 1 / 60;

function playFrames(
  layout: Layout,
  you: Standing,
  extents: FigureExtents,
  from: number,
  seconds: number,
): Pose {
  let pose = makePose();

  for (let time = from; time <= from + seconds; time += FRAME) {
    pose = shotPose(makePose(), "portrait", {
      ...input(layout, [you], extents),
      time,
    });
  }

  return pose;
}

function rising(look: Avatar): Standing {
  const made = seat(look);

  made.figure.group.scale.setScalar(0.001);
  made.figure.group.updateMatrixWorld(true);

  return { ...made, arrive: 0.5 };
}

const PORTRAIT_AREAS: ReadonlyArray<[string, number, number]> = [
  ["a phone with the Your look sheet open", 390, 350],
  ["a short phone with the sheet open", 390, 228],
  ["a phone with the keyboard open", 390, 144],
  ["a desktop beside the sheet", 992, 788],
  ["a wide desktop", 1712, 900],
];

describe("the lobby portrait", () => {
  for (const body of BODIES) {
    for (const [name, width, height] of PORTRAIT_AREAS) {
      it(`shows the whole ${body} figure, boots to wizard hat tip, on ${name}`, () => {
        const layout = layoutOf(width, height);
        const you = seat({ ...TALLEST, body });
        const pose = shotPose(makePose(), "portrait", input(layout, [you]));
        const bounds = screenBounds(you.figure.group, cameraFor(pose, layout));
        const edge = 1 - (2 * 8) / height;

        expect(bounds.top).toBeLessThan(edge);
        expect(bounds.bottom).toBeGreaterThan(-edge);
        expect(bounds.left).toBeGreaterThan(-1);
        expect(bounds.right).toBeLessThan(1);
        expect(bounds.top - bounds.bottom).toBeGreaterThan(1.4);
      });
    }
  }

  it("stays put when the player trades the wizard hat for a bare head", () => {
    const layout = layoutOf(390, 350);
    const extents = new FigureExtents();
    const tall = shotPose(
      makePose(),
      "portrait",
      input(layout, [seat(TALLEST)], extents),
    );
    const bare = shotPose(
      makePose(),
      "portrait",
      input(layout, [seat({ ...TALLEST, headwear: "bare" })], extents),
    );

    expect(bare.dist).toBeCloseTo(tall.dist, 5);
    expect(bare.height).toBeCloseTo(tall.height, 5);
    expect(bare.look.y).toBeCloseTo(tall.look.y, 5);
  });

  for (const [width, height] of [
    [390, 350],
    [992, 788],
  ] as const) {
    it(`eases, not cuts, to a taller hat picked after the portrait settles at ${width}px`, () => {
      const layout = layoutOf(width, height);
      const extents = new FigureExtents();
      const hooded = { ...TALLEST, headwear: "hood" } as const;
      const settled = playFrames(layout, seat(hooded), extents, 0, 2);
      const wizard = seat(TALLEST);
      const next = playFrames(layout, wizard, extents, 2 + FRAME, 0);
      const later = playFrames(layout, wizard, extents, 2 + 2 * FRAME, 3);
      const tall = shotPose(makePose(), "portrait", input(layout, [wizard]));

      expect(tall.height - settled.height).toBeGreaterThan(0.3);
      expect(Math.abs(next.height - settled.height)).toBeLessThan(
        0.1 * Math.abs(tall.height - settled.height),
      );
      expect(Math.abs(next.dist - settled.dist)).toBeLessThan(
        0.1 * Math.abs(tall.dist - settled.dist),
      );
      expect(later.height).toBeCloseTo(tall.height, 2);
      expect(later.dist).toBeCloseTo(tall.dist, 2);
    });
  }

  it("eases, not cuts, when your own figure finishes rising during the portrait", () => {
    const layout = layoutOf(390, 350);
    const extents = new FigureExtents();
    const hooded = { ...TALLEST, headwear: "hood" } as const;
    const resting = playFrames(layout, rising(hooded), extents, 0, 1);
    const risen = seat(hooded);
    const next = playFrames(layout, risen, extents, 1 + FRAME, 0);
    const later = playFrames(layout, risen, extents, 1 + 2 * FRAME, 3);
    const standing = shotPose(makePose(), "portrait", input(layout, [risen]));

    expect(Math.abs(standing.height - resting.height)).toBeGreaterThan(0.3);
    expect(Math.abs(next.height - resting.height)).toBeLessThan(
      0.1 * Math.abs(standing.height - resting.height),
    );
    expect(later.height).toBeCloseTo(standing.height, 2);
  });

  it("cuts to the new framing after a settle, as reduced motion does", () => {
    const layout = layoutOf(390, 350);
    const extents = new FigureExtents();

    playFrames(layout, seat({ ...TALLEST, headwear: "hood" }), extents, 0, 2);
    extents.settle();
    const wizard = seat(TALLEST);
    const next = playFrames(layout, wizard, extents, 2 + FRAME, 0);
    const tall = shotPose(makePose(), "portrait", input(layout, [wizard]));

    expect(next.height).toBeCloseTo(tall.height, 5);
    expect(next.dist).toBeCloseTo(tall.dist, 5);
  });

  it("keeps a resting frame while the new look is still rising", () => {
    const layout = layoutOf(390, 350);
    const rising = seat(TALLEST);

    rising.figure.group.scale.setScalar(0.001);
    rising.figure.group.updateMatrixWorld(true);
    const pose = shotPose(
      makePose(),
      "portrait",
      input(layout, [{ ...rising, arrive: 0.2 }]),
    );

    expect(pose.look.y).toBeGreaterThan(1);
    expect(
      Math.hypot(pose.look.x - rising.at.x, pose.look.z - rising.at.z),
    ).toBeLessThan(1.5);
  });

  const SEATINGS: ReadonlyArray<[string, ReadonlyArray<number>, number]> = [
    ["the host just before you", [7], 0.5],
    ["the host just after you", [9], 0.5],
    ["a neighbour before and one two seats after", [7, 0], 0.5],
    ["a neighbour on each side", [7, 9], 1.5],
    ["a five-player lobby", [7, 9, 0, 1], 1.5],
    ["a full table", [0, 1, 2, 3, 4, 5, 6, 7, 9], 1.5],
  ];

  for (const [name, seats, slack] of SEATINGS) {
    it(`keeps every other player in the frame out of the foreground, with ${name}`, () => {
      const you = seat(TALLEST, seatAngle(8));
      const others = seats.map((s) => seat(TALLEST, seatAngle(s), `p${s}`));

      for (const [width, height] of [
        [390, 350],
        [992, 788],
      ] as const) {
        const layout = layoutOf(width, height);
        const camera = cameraFor(
          shotPose(makePose(), "portrait", input(layout, [...others, you])),
          layout,
        );
        const yours = nearest(you.figure.group, camera.position);

        for (const other of others.filter((o) =>
          inFrame(o.figure.group, camera),
        )) {
          expect(nearest(other.figure.group, camera.position)).toBeGreaterThan(
            yours - slack,
          );
        }
      }
    });
  }

  it("keeps its side when another player sits down during the portrait", () => {
    const layout = layoutOf(390, 350);
    const turn = new PortraitTurn();
    const you = seat(TALLEST, seatAngle(8));
    const host = seat(TALLEST, seatAngle(7), "host");
    const before = shotPose(
      makePose(),
      "portrait",
      input(layout, [host, you], new FigureExtents(), turn),
    );
    const after = shotPose(
      makePose(),
      "portrait",
      input(
        layout,
        [host, you, seat(TALLEST, seatAngle(9), "late")],
        new FigureExtents(),
        turn,
      ),
    );

    expect(after.az).toBeCloseTo(before.az, 5);
    expect(after.dist).toBeCloseTo(before.dist, 5);
  });

  it("keeps the camera above the table and clear of every other seat", () => {
    const angles = Array.from(
      { length: 10 },
      (_, i) => (i / 10) * Math.PI * 2 + Math.PI / 10,
    );
    const standing = angles.map((angle, i) =>
      seat(TALLEST, angle, i === 7 ? "you" : `p${i}`),
    );

    for (const [width, height] of [
      [390, 350],
      [390, 144],
      [992, 788],
    ] as const) {
      const pose = shotPose(
        makePose(),
        "portrait",
        input(layoutOf(width, height), standing),
      );
      const camera = new Vector3(
        Math.sin(pose.az) * pose.dist,
        pose.height,
        Math.cos(pose.az) * pose.dist,
      );

      expect(camera.y).toBeGreaterThan(1.5);

      for (const other of standing.filter((s) => !s.isYou)) {
        expect(
          Math.hypot(camera.x - other.at.x, camera.z - other.at.z),
        ).toBeGreaterThan(1.2);
      }
    }
  });
});

const FLARED_ROBE: ReadonlyArray<readonly [number, number]> = [
  [0.47, 0],
  [0.44, 0.25],
  [0.36, 0.8],
  [0.31, 1.05],
  [0.12, 1.18],
  [0.23, 1.3],
  [0.24, 1.42],
  [0.34, 1.47],
  [0.13, 1.52],
  [0, 2.096],
];

function still(): void {}

function flaredRobe(): Standing {
  const group = new Group();
  const at = new Vector3(
    Math.cos(YOU_ANGLE) * STAND,
    0,
    Math.sin(YOU_ANGLE) * STAND,
  );

  group.add(
    new Mesh(
      new LatheGeometry(
        FLARED_ROBE.map(([r, y]) => new Vector2(r, y)),
        16,
      ),
    ),
  );
  group.position.copy(at);
  group.scale.setScalar(SEATED_SCALE);
  group.updateMatrixWorld(true);

  return {
    id: "you",
    isYou: true,
    angle: YOU_ANGLE,
    at,
    arrive: 1,
    figure: {
      group,
      poseHead: still,
      setAway: still,
      setGlow: still,
      dispose: still,
    },
  };
}

const BOOT_GAP = 0.06;

describe("the lobby portrait of a figure widest at the shoulders or at the hem", () => {
  const figures: ReadonlyArray<[string, () => Standing]> = [
    [
      "the male figure in a wizard hat",
      () => seat({ ...TALLEST, body: "male" }),
    ],
    ["the female figure in a wizard hat", () => seat(TALLEST)],
    ["a robe flared to the ground", flaredRobe],
  ];

  for (const [figureName, make] of figures) {
    for (const [name, width, height] of PORTRAIT_AREAS) {
      it(`frames ${figureName} whole, over 70% of the height, boots at the bottom, on ${name}`, () => {
        const layout = layoutOf(width, height);
        const you = make();
        const pose = shotPose(makePose(), "portrait", input(layout, [you]));
        const bounds = screenBounds(you.figure.group, cameraFor(pose, layout));
        const edge = 1 - (2 * 8) / height;
        const bottomMargin = (2 * 14) / height;

        expect(bounds.top).toBeLessThan(edge);
        expect(bounds.bottom).toBeGreaterThan(-edge);
        expect(bounds.left).toBeGreaterThan(-1);
        expect(bounds.right).toBeLessThan(1);
        expect(bounds.top - bounds.bottom).toBeGreaterThan(1.4);
        expect(bounds.bottom + 1 - bottomMargin).toBeLessThan(BOOT_GAP);
      });
    }
  }
});

describe("the lobby portrait's outline", () => {
  it("picks up a wider outline within 250 ms of scene time, not on every frame", () => {
    const layout = layoutOf(390, 350);
    const extents = new FigureExtents();
    const you = flaredRobe();
    const [robe] = you.figure.group.children;
    const frame = (time: number) =>
      shotPose(makePose(), "portrait", {
        ...input(layout, [you], extents),
        time,
      });
    const first = frame(0);

    robe?.scale.set(1.5, 1, 1.5);

    for (let f = 1; f * FRAME < 0.25 - 1e-9; f++) {
      const held = frame(f * FRAME);

      expect(held.dist).toBe(first.dist);
      expect(held.height).toBe(first.height);
    }

    const picked = frame(0.25 + FRAME);

    expect(picked.dist - first.dist).toBeGreaterThan(0.02);
  });
});

const SWAYING_BOOT_GAP = 0.055;
const SWAY_SECONDS = 16;
const SWAY_PHASES = [0, 8 * 1.7];

describe("the lobby portrait of a figure swaying at the default settings", () => {
  for (const body of BODIES) {
    for (const [name, width, height] of PORTRAIT_AREAS) {
      it(`keeps the ${body} figure in a wizard hat whole, over 70% of the height, boots at the bottom, on ${name}`, () => {
        const layout = layoutOf(width, height);
        const edge = 1 - (2 * 8) / height;
        const bottomMargin = (2 * 14) / height;

        for (const phase of SWAY_PHASES) {
          const you = seat({ ...TALLEST, body });
          const extents = new FigureExtents();

          for (let frame = 0; frame <= SWAY_SECONDS * 60; frame++) {
            const time = frame * FRAME;

            poseSeated({ ...you, phase, floor: 0 }, you.angle, time, defaults);
            const pose = shotPose(makePose(), "portrait", {
              ...input(layout, [you], extents),
              time,
            });

            if (frame % 3 !== 1) {
              continue;
            }

            const bounds = screenBounds(
              you.figure.group,
              cameraFor(pose, layout),
            );

            expect(bounds.top).toBeLessThan(edge);
            expect(bounds.bottom).toBeGreaterThan(-edge);
            expect(bounds.left).toBeGreaterThan(-1);
            expect(bounds.right).toBeLessThan(1);
            expect(bounds.top - bounds.bottom).toBeGreaterThan(1.4);
            expect(bounds.bottom + 1 - bottomMargin).toBeLessThan(
              SWAYING_BOOT_GAP,
            );
          }
        }
      });
    }
  }
});

const RESTING_POSES: ReadonlyArray<
  [number, number, number, number, number, [number, number, number]]
> = [
  [
    390,
    350,
    -1.6009054550731767,
    3.603251326808252,
    3.6956989780408076,
    [0.008038253324652994, 2.109398064670494, -5.164659941526361],
  ],
  [
    390,
    144,
    -1.4135768970090774,
    4.204952039838787,
    3.9894053121115642,
    [0.012699043440552723, 2.1587061110672425, -5.1768022070999],
  ],
  [
    992,
    788,
    -1.4686012454247928,
    3.993064461965167,
    3.6895357742909143,
    [0.004590663021765327, 2.0869710860441524, -5.163126749521958],
  ],
];

describe("the lobby portrait before your figure has risen", () => {
  for (const [width, height, az, dist, camY, look] of RESTING_POSES) {
    it(`frames the resting extent exactly as before the measured outline, at ${width}x${height}`, () => {
      const layout = layoutOf(width, height);
      const pose = shotPose(
        makePose(),
        "portrait",
        input(layout, [rising(TALLEST)]),
      );

      expect(pose.az).toBeCloseTo(az, 12);
      expect(pose.dist).toBeCloseTo(dist, 12);
      expect(pose.height).toBeCloseTo(camY, 12);
      expect(pose.look.x).toBeCloseTo(look[0], 12);
      expect(pose.look.y).toBeCloseTo(look[1], 12);
      expect(pose.look.z).toBeCloseTo(look[2], 12);
    });
  }
});

describe("the table shot", () => {
  it("shows the whole Round Table in the table shot on tall screens at every seat count", () => {
    const angles = Array.from(
      { length: 10 },
      (_, i) => (i / 10) * Math.PI * 2 + Math.PI / 10,
    );
    const rim = Array.from({ length: 64 }, (_, i) => {
      const a = (i / 64) * Math.PI * 2;

      return new Vector3(
        Math.sin(a) * PLINTH_RADIUS,
        0.04,
        Math.cos(a) * PLINTH_RADIUS,
      );
    });
    const cropped: Array<string> = [];

    for (let count = 5; count <= 10; count++) {
      for (let you = 0; you < count; you++) {
        const standing = angles
          .slice(0, count)
          .map((angle, i) =>
            seat(DEFAULT_AVATAR, angle, i === you ? "you" : `p${i}`),
          );
        const youAngle = angles[you] ?? 0;

        for (const [width, height] of [
          [320, 520],
          [390, 640],
          [390, 844],
          [900, 1440],
        ] as const) {
          const layout = layoutOf(width, height);
          const pose = shotPose(makePose(), "table", {
            ...input(layout, standing),
            youAz: Math.atan2(Math.cos(youAngle), Math.sin(youAngle)),
          });
          const camera = cameraFor(pose, layout);
          const v = new Vector3();

          if (
            rim.some((p) => {
              v.copy(p).project(camera);

              return Math.abs(v.x) > 1 || Math.abs(v.y) > 1;
            })
          ) {
            cropped.push(`${count} seats, you at ${you}, ${width}x${height}`);
          }
        }
      }
    }

    expect(cropped).toEqual([]);
  });
});

describe("the table shot on wide screens", () => {
  it("keeps every figure and every waystone whole at every seat count", () => {
    const angles = Array.from(
      { length: 10 },
      (_, i) => (i / 10) * Math.PI * 2 + Math.PI / 10,
    );
    const stones = angles.flatMap((a) => {
      const out = new Vector3(Math.cos(a), 0, Math.sin(a));
      const along = new Vector3(-Math.sin(a), 0, Math.cos(a));

      return [-0.5, 0.5].flatMap((side) =>
        [0, 1.25].map((y) =>
          out
            .clone()
            .multiplyScalar(WAYSTONE_RING)
            .addScaledVector(along, side)
            .setY(y),
        ),
      );
    });
    const cropped: Array<string> = [];

    for (let count = 5; count <= 10; count++) {
      for (let you = 0; you < count; you++) {
        const standing = angles
          .slice(0, count)
          .map((angle, i) => seat(TALLEST, angle, i === you ? "you" : `p${i}`));
        const youAngle = angles[you] ?? 0;

        for (const [width, height] of [
          [1000, 900],
          [1440, 900],
          [1540, 1020],
        ] as const) {
          const layout = layoutOf(width, height);
          const pose = shotPose(makePose(), "table", {
            ...input(layout, standing),
            youAz: Math.atan2(Math.cos(youAngle), Math.sin(youAngle)),
          });
          const camera = cameraFor(pose, layout);
          const v = new Vector3();

          if (
            stones.some((p) => {
              v.copy(p).project(camera);

              return Math.abs(v.x) > 1 || Math.abs(v.y) > 1;
            })
          ) {
            cropped.push(
              `${count} seats, you at ${you}, a waystone, ${width}x${height}`,
            );
          }

          for (const s of standing) {
            const b = screenBounds(s.figure.group, camera);

            if (b.left < -1 || b.right > 1 || b.bottom < -1 || b.top > 1) {
              cropped.push(
                `${count} seats, you at ${you}, ${s.id}, ${width}x${height}`,
              );
            }
          }
        }
      }
    }

    expect(cropped).toEqual([]);
  });
});
