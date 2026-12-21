import {
  Box3,
  type BufferGeometry,
  Color,
  Group,
  type Material,
  type Mesh,
  type Object3D,
  Raycaster,
  Texture,
  Triangle,
  Vector3,
} from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type Avatar, DEFAULT_AVATAR } from "@/shared/avatar";
import { EmblemTextures, figure } from "../avatar";
import {
  at,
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
import { HEAD, type Seating, STAND, type Standing } from "../seating";
import type { FlightPath, Layout } from "../types";
import {
  flightOrbit,
  heroOrbit,
  type Lift,
  liftFor,
  LiftLatch,
  LOWEST_CAMERA,
  makeOrbit,
  type Orbit,
  PINE_CLEARANCE,
} from "./star-table-orbit";
import { TablePlayView } from "./table-play";
import {
  FigureExtents,
  makePose,
  type Pose,
  PortraitTurn,
  shotPose,
  type ShotInput,
} from "./table-shots";

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in palette: every token reads as one colour
const palette = new Proxy(
  {},
  { get: () => new Color(0.5, 0.4, 0.3) },
) as Palette;

const fakeContext = new Proxy(
  {},
  {
    get: (_, key) =>
      key === "createImageData"
        ? (w: number, h: number) => ({
            data: new Uint8ClampedArray(w * h * 4),
          })
        : () => undefined,
    set: () => true,
  },
);

vi.stubGlobal("document", {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => fakeContext,
  }),
});
vi.stubGlobal(
  "Path2D",
  class {
    constructor() {
      return new Proxy(this, { get: () => () => undefined });
    }
  },
);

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

interface Framing extends Orbit {
  shot: string;
  aspect: number;
}

class BlankEmblems extends EmblemTextures {
  override get(): Texture {
    return new Texture();
  }
}

const SEATS = 10;
const SEAT_ANGLES = Array.from(
  { length: SEATS },
  (_, i) => (i / SEATS) * Math.PI * 2 + Math.PI / SEATS,
);
const SCREEN_WIDTHS = [320, 390, 639, 640, 1024, 1440, 2560];
const SHOT_ASPECTS = [0.46, 1.6];
const POINTERS = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => ({ x, y })));
const SHOT_TIMES = [0, 26];
const TALLEST: Avatar = {
  ...DEFAULT_AVATAR,
  body: "female",
  headwear: "wizard",
};

function screens(): Array<Layout> {
  return SHOT_ASPECTS.flatMap((aspect) =>
    SCREEN_WIDTHS.map((width) => {
      const height = Math.round(width / aspect);

      return { width, height, aspect: width / height, wide: false };
    }),
  );
}

function seated(look: Avatar, seat: number, isYou: boolean): Standing {
  const angle = at(SEAT_ANGLES, seat);
  const made = figure(palette, look, new BlankEmblems(new Bin()));
  const spot = new Vector3(Math.cos(angle) * STAND, 0, Math.sin(angle) * STAND);

  made.group.position.copy(spot);
  made.group.rotation.y = Math.atan2(-Math.cos(angle), -Math.sin(angle));
  made.group.scale.setScalar(HEAD / 2.15);
  made.group.updateMatrixWorld(true);

  return {
    id: `seat-${seat}`,
    isYou,
    angle,
    at: spot,
    arrive: 1,
    figure: made,
  };
}

function subsets<T>(items: ReadonlyArray<T>, size: number): Array<Array<T>> {
  if (size === 0) {
    return [[]];
  }

  return items.flatMap((item, i) =>
    subsets(items.slice(i + 1), size - 1).map((rest) => [item, ...rest]),
  );
}

function cardCornersFor(): (
  standing: ReadonlyArray<Standing>,
  faces: number,
) => Array<Vector3> {
  let current: ReadonlyArray<Standing> = [];
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a stand-in for the seating, which needs a browser
  const seating = {
    standing: () => current,
    ringLook: null,
  } as unknown as Seating;
  const view = new TablePlayView(palette, new Bin(), new Group(), seating);

  return (standing, faces) => {
    current = standing;
    view.set({
      shot: "cards",
      leaderId: null,
      teamIds: [],
      cards: Array.from({ length: faces }, () => "success" as const),
      cardsShown: faces,
      cardsSettled: true,
    });
    view.update(1 / 60, 0, null, true);

    return view.cardCorners([]);
  };
}

let shotCache: Array<Framing> | null = null;

function tableShots(): Array<Framing> {
  shotCache ??= framings();

  return shotCache;
}

function framings(): Array<Framing> {
  const out: Array<Framing> = [];
  const corners = cardCornersFor();
  const looks = [DEFAULT_AVATAR, TALLEST];
  const figures = looks.map((look) =>
    SEAT_ANGLES.map((_, seat) => [
      seated(look, seat, false),
      seated(look, seat, true),
    ]),
  );

  const add = (pose: Pose, shot: string, layout: Layout) => {
    out.push({
      az: pose.az,
      dist: pose.dist,
      height: pose.height,
      shot: `${shot} at ${layout.width}x${layout.height}`,
      aspect: layout.aspect,
    });
  };

  for (let count = 5; count <= SEATS; count++) {
    for (let you = 0; you < count; you++) {
      for (const [l, byLook] of figures.entries()) {
        const standing = byLook
          .slice(0, count)
          .map((pair, seat) => at(pair, seat === you ? 1 : 0));
        const cards = [2, 3, 4, 5].map((faces) => corners(standing, faces));
        const extents = new Map(
          SHOT_TIMES.map((time) => [time, new FigureExtents()]),
        );

        for (const layout of screens()) {
          for (const pointer of POINTERS) {
            for (const time of SHOT_TIMES) {
              const input: ShotInput = {
                layout,
                standing,
                teamIds: [],
                youAz: Math.atan2(
                  Math.cos(at(SEAT_ANGLES, you)),
                  Math.sin(at(SEAT_ANGLES, you)),
                ),
                cardCorners: [],
                time,
                pointer,
                extents: extents.get(time) ?? new FigureExtents(),
                turn: new PortraitTurn(),
              };
              const seats = `${count} seats, you at ${you}, look ${l}`;

              for (const shot of [
                "role",
                "table",
                "portrait",
                "wide",
              ] as const) {
                add(
                  shotPose(makePose(), shot, input),
                  `${shot}, ${seats}`,
                  layout,
                );
              }

              for (const [k, cardCorners] of cards.entries()) {
                add(
                  shotPose(makePose(), "cards", { ...input, cardCorners }),
                  `cards (${k + 2}), ${seats}`,
                  layout,
                );
              }

              if (you > 0 || l > 0 || time > 0 || pointer.y !== 0) {
                continue;
              }

              for (const s of standing) {
                for (const shot of ["named", "merlin"] as const) {
                  const named = { ...input, namedId: s.id, merlinId: s.id };

                  add(
                    shotPose(makePose(), shot, named),
                    `${shot} ${s.id}, ${seats}`,
                    layout,
                  );
                }
              }

              for (let size = 2; size <= 5; size++) {
                for (const team of subsets(standing, size)) {
                  const teamIds = team.map((s) => s.id);

                  add(
                    shotPose(makePose(), "team", { ...input, teamIds }),
                    `team ${teamIds.join(" ")}, ${seats}`,
                    layout,
                  );
                }
              }
            }
          }
        }
      }
    }
  }

  return out;
}

function* flightsInto(shots: ReadonlyArray<Framing>): Generator<Framing> {
  const paths = [undefined, "create", "join", "back"] as const;
  const seen = new Set<string>();

  for (const framed of shots) {
    const key = `${framed.aspect < 1}:${framed.dist.toFixed(2)}:${framed.height.toFixed(2)}`;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);

    for (const y of [-1, 1]) {
      for (const time of [0, 20]) {
        const hero = heroOrbit(time, { x: 0, y }, framed.aspect);

        for (const path of paths) {
          for (let blend = 0.05; blend < 1; blend += 0.05) {
            yield {
              ...flightOrbit(hero, framed, blend, path),
              shot: `${path ?? "no"} flight into ${framed.shot}`,
              aspect: framed.aspect,
            };
          }
        }
      }
    }
  }
}

interface LanternBand {
  ring: number;
  top: number;
  bottom: number;
}

function lanternBands(root: Object3D): Array<LanternBand> {
  const centres = named(root, "lantern-halos").geometry.getAttribute(
    "position",
  );
  const bands: Array<LanternBand> = [];
  let lowest = Infinity;

  for (const post of meshes(root.getObjectByName("lanterns") ?? new Group())) {
    eachVertex(post, (_x, y) => {
      lowest = Math.min(lowest, y);
    });
  }

  for (let i = 0; i < centres.count; i += 4) {
    bands.push({
      ring: Math.hypot(centres.getX(i), centres.getZ(i)),
      top: centres.getY(i) + HALO_SIZE / 2 + NEAR_MARGIN,
      bottom: Math.min(lowest, centres.getY(i) - HALO_SIZE / 2) - NEAR_MARGIN,
    });
  }

  return bands;
}

function lanternHits<T extends Orbit>(
  bands: ReadonlyArray<LanternBand>,
  cameras: Iterable<T>,
): Array<T> {
  const reach = HALO_SIZE / 2 + NEAR_MARGIN;
  const hits: Array<T> = [];

  for (const camera of cameras) {
    if (
      bands.some(
        (band) =>
          Math.abs(camera.dist - band.ring) < reach &&
          camera.height > band.bottom &&
          camera.height < band.top,
      )
    ) {
      hits.push(camera);
    }
  }

  return hits;
}

const PINE_CELL = PINE_CLEARANCE;
const HERO_TIMES = [0, 25, 50, 75, 100, 125, 150, 175, 200];

function cellKey(x: number, y: number, z: number): number {
  return ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
}

class PineField {
  private readonly triangles: Array<Triangle> = [];
  private readonly cells = new Map<number, Array<number>>();
  private readonly seen: Array<number> = [];
  private stamp = 0;
  private readonly camera = new Vector3();
  private readonly closest = new Vector3();

  constructor(roots: ReadonlyArray<Object3D>) {
    for (const root of roots) {
      const pos = named(root, "forest").geometry.getAttribute("position");

      for (let i = 0; i < pos.count; i += 3) {
        const triangle = new Triangle(
          new Vector3().fromBufferAttribute(pos, i),
          new Vector3().fromBufferAttribute(pos, i + 1),
          new Vector3().fromBufferAttribute(pos, i + 2),
        );
        const box = new Box3().setFromPoints([
          triangle.a,
          triangle.b,
          triangle.c,
        ]);
        const index = this.triangles.push(triangle) - 1;

        for (let x = this.cell(box.min.x); x <= this.cell(box.max.x); x++) {
          for (let y = this.cell(box.min.y); y <= this.cell(box.max.y); y++) {
            for (let z = this.cell(box.min.z); z <= this.cell(box.max.z); z++) {
              const key = cellKey(x, y, z);
              const list = this.cells.get(key);

              if (list) {
                list.push(index);
              } else {
                this.cells.set(key, [index]);
              }
            }
          }
        }

        this.seen.push(0);
      }
    }
  }

  gap(orbit: Readonly<Orbit>): number {
    const camera = this.camera.set(
      Math.sin(orbit.az) * orbit.dist,
      orbit.height,
      Math.cos(orbit.az) * orbit.dist,
    );
    const cx = this.cell(camera.x);
    const cy = this.cell(camera.y);
    const cz = this.cell(camera.z);
    let near = Infinity;

    this.stamp += 1;

    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let y = cy - 1; y <= cy + 1; y++) {
        for (let z = cz - 1; z <= cz + 1; z++) {
          for (const index of this.cells.get(cellKey(x, y, z)) ?? []) {
            if (this.seen[index] === this.stamp) {
              continue;
            }

            this.seen[index] = this.stamp;
            this.triangles[index]?.closestPointToPoint(camera, this.closest);
            near = Math.min(near, this.closest.distanceTo(camera));
          }
        }
      }
    }

    return near;
  }

  private cell(value: number): number {
    return Math.floor(value / PINE_CELL);
  }
}

function pineGrazes<T extends Orbit>(
  pines: PineField,
  cameras: Iterable<T>,
): Array<T & { gap: number }> {
  const hits: Array<T & { gap: number }> = [];

  for (const camera of cameras) {
    const gap = pines.gap(camera);

    if (gap < PINE_CLEARANCE) {
      hits.push({ ...camera, gap });
    }
  }

  return hits;
}

const MOVE_PARTNERS = 6;
const CREATE_RISE = 15;
const FLIGHT_STEPS = 200;
const MOST_HEIGHT_BEND = 0.01;
const LONGEST_HOLD = FLIGHT_STEPS / 20;

const SWAY_PEAKS = [0, Math.PI / 2 / 0.08, (3 * Math.PI) / 2 / 0.08];

interface Flight {
  framed: Framing;
  hero: Orbit;
  path: FlightPath | undefined;
  lift: Lift;
}

function* flights(shots: ReadonlyArray<Framing>): Generator<Flight> {
  const seen = new Set<string>();

  for (const framed of shots) {
    const key = `${framed.aspect < 1}:${framed.dist.toFixed(2)}:${framed.height.toFixed(2)}`;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);

    for (const y of [-1, 1]) {
      for (const time of SWAY_PEAKS) {
        const hero = heroOrbit(time, { x: 0, y }, framed.aspect);

        for (const path of [undefined, "create", "join", "back"] as const) {
          yield { framed, hero, path, lift: liftFor(hero, framed, path) };
        }
      }
    }
  }
}

const POINTER_LAYOUTS: ReadonlyArray<Layout> = [
  { width: 320, height: 696, aspect: 320 / 696, wide: false },
  { width: 640, height: 1391, aspect: 640 / 1391, wide: false },
];
const POINTER_FLIGHTS = [
  { path: "join", seconds: 3.4, from: 0, to: 1 },
  { path: "back", seconds: 1.9, from: 1, to: 0 },
] as const;
const FRAME = 1 / 60;

interface LiveFrame {
  height: number;
  base: number;
}

interface LiveFlight {
  frames: Array<LiveFrame>;
  lifted: boolean;
}

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function flyLive(
  layout: Layout,
  count: number,
  you: number,
  flight: (typeof POINTER_FLIGHTS)[number],
  mouse: boolean,
): LiveFlight {
  const standing = Array.from({ length: count }, (_, seat) =>
    seated(DEFAULT_AVATAR, seat, seat === you),
  );
  const youAz = Math.atan2(
    Math.cos(at(SEAT_ANGLES, you)),
    Math.sin(at(SEAT_ANGLES, you)),
  );
  const extents = new FigureExtents();
  const turn = new PortraitTurn();
  const latch = new LiftLatch();
  const pointer = { x: -1, y: -1 };
  const hero = makeOrbit();
  const flown = makeOrbit();
  const frames: Array<LiveFrame> = [];
  let lifted = false;
  let time = 10;

  for (let progress = 0; progress < 1;) {
    progress = Math.min(1, progress + FRAME / flight.seconds);
    time += FRAME;
    const blend = flight.from + (flight.to - flight.from) * easeInOut(progress);
    const aim = mouse && progress > 0.5 ? 1 : -1;
    const ease = 1 - Math.exp(-FRAME * 2.5);

    pointer.x += (aim - pointer.x) * ease;
    pointer.y += (aim - pointer.y) * ease;
    const framed = shotPose(makePose(), "table", {
      layout,
      standing,
      teamIds: [],
      youAz,
      cardCorners: [],
      time,
      pointer,
      extents,
      turn,
    });

    heroOrbit(time, pointer, layout.aspect, hero);
    const lift = latch.latch(hero, framed, blend, flight.path, layout);

    flightOrbit(hero, framed, blend, flight.path, flown, lift);
    lifted ||= lift.rise > (flight.path === "join" ? -3.5 : 2);
    frames.push({
      height: flown.height,
      base: hero.height + (framed.height - hero.height) * blend,
    });
  }

  return { frames, lifted };
}

function* finelyInto(shots: ReadonlyArray<Framing>): Generator<Framing> {
  const paths = [undefined, "join", "back"] as const;
  const seen = new Set<string>();
  const flown = makeOrbit();

  for (const framed of shots) {
    const key = `${framed.aspect < 1}:${framed.dist.toFixed(2)}:${framed.height.toFixed(2)}`;

    if (seen.has(key) || framed.dist < CAMERA_CLEARANCE - PINE_CLEARANCE - 3) {
      continue;
    }

    seen.add(key);

    for (const y of [-1, 1]) {
      for (const time of HERO_TIMES) {
        const hero = heroOrbit(time, { x: 0, y }, framed.aspect);

        for (const path of paths) {
          const lift = liftFor(hero, framed, path);

          for (let blend = 0.01; blend < 1; blend += 0.01) {
            flightOrbit(hero, framed, blend, path, flown, lift);

            yield {
              ...flown,
              shot: `${path ?? "no"} flight at ${blend.toFixed(2)} out of ${framed.shot}`,
              aspect: framed.aspect,
            };
          }
        }
      }
    }
  }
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

  beforeAll(() => {
    tableShots();
  }, 60_000);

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
    expect(lanternHits(lanternBands(high), cameraSweep())).toEqual([]);
  });

  it("keeps every lantern and halo out of every table shot and the flights into it", () => {
    const shots = tableShots();
    const bands = lanternBands(high);

    expect(shots.length).toBeGreaterThan(1000);
    expect(lanternHits(bands, shots)).toEqual([]);
    expect(lanternHits(bands, flightsInto(shots))).toEqual([]);
  });

  it("keeps the camera over the pines in every flight between the landing and a table shot", () => {
    const shots = tableShots();
    const pines = new PineField([high, lite]);

    expect(pineGrazes(pines, cameraSweep())).toEqual([]);
    expect(pineGrazes(pines, shots)).toEqual([]);
    expect(pineGrazes(pines, finelyInto(shots)).slice(0, 5)).toEqual([]);
  }, 60_000);

  it("leaves every move between two table shots on the straight line between them", () => {
    const shots = tableShots();
    const hero = heroOrbit(0, { x: 0, y: 0 }, 1);
    const moved = makeOrbit();
    const bent: Array<string> = [];

    for (const [i, from] of shots.entries()) {
      for (const to of shots.slice(i + 1, i + 1 + MOVE_PARTNERS)) {
        if (to.aspect !== from.aspect) {
          continue;
        }

        for (let t = 0; t <= 1; t += 0.1) {
          const mixed = {
            az: from.az + (to.az - from.az) * t,
            dist: from.dist + (to.dist - from.dist) * t,
            height: from.height + (to.height - from.height) * t,
          };

          for (const path of [undefined, "create", "join", "back"] as const) {
            flightOrbit(hero, mixed, 1, path, moved);

            if (
              Math.abs(moved.az - mixed.az) > 1e-9 ||
              Math.abs(moved.dist - mixed.dist) > 1e-9 ||
              Math.abs(moved.height - Math.max(LOWEST_CAMERA, mixed.height)) >
                1e-9
            ) {
              bent.push(`${from.shot} to ${to.shot} at ${t.toFixed(2)}`);
            }
          }
        }
      }
    }

    expect(bent.slice(0, 5)).toEqual([]);
  }, 60_000);

  it("changes the height of every flight smoothly, without a hold and then a drop", () => {
    const rough: Array<string> = [];
    const flown = makeOrbit();

    for (const { framed, hero, path, lift } of flights(tableShots())) {
      if (path === "create") {
        if (lift.rise !== CREATE_RISE) {
          rough.push(`create flight into ${framed.shot}: lifted`);
        }

        continue;
      }

      const heights = Array.from(
        { length: FLIGHT_STEPS + 1 },
        (_, step) =>
          flightOrbit(hero, framed, step / FLIGHT_STEPS, path, flown, lift)
            .height,
      );
      let held = 0;

      for (let step = 1; step < FLIGHT_STEPS; step++) {
        const before = at(heights, step - 1);
        const now = at(heights, step);
        const after = at(heights, step + 1);
        const bend = Math.abs(after - 2 * now + before);

        held = Math.abs(after - now) < 1e-9 ? held + 1 : 0;

        if (bend > MOST_HEIGHT_BEND || held >= LONGEST_HOLD) {
          rough.push(
            `${path ?? "no"} flight into ${framed.shot} at ${step}: bend ${bend.toFixed(4)}, held ${held}`,
          );
          break;
        }
      }
    }

    expect(rough.slice(0, 5)).toEqual([]);
  }, 60_000);

  it("moves a lifted flight with the pointer exactly as an unlifted one", () => {
    const bent: Array<string> = [];
    let lifted = 0;

    for (const layout of POINTER_LAYOUTS) {
      for (const count of [5, 8]) {
        for (const you of [0, count - 1]) {
          for (const flight of POINTER_FLIGHTS) {
            const still = flyLive(layout, count, you, flight, false);
            const moved = flyLive(layout, count, you, flight, true);

            lifted += still.lifted ? 1 : 0;

            for (const [i, now] of moved.frames.entries()) {
              const was = at(still.frames, i);
              const clamped = Math.min(now.height, was.height) <= LOWEST_CAMERA;

              if (
                !clamped &&
                Math.abs(now.height - was.height - (now.base - was.base)) > 1e-9
              ) {
                bent.push(
                  `${flight.path} flight, ${count} seats, you at ${you}, ${layout.width}x${layout.height}, frame ${i}`,
                );
                break;
              }
            }
          }
        }
      }
    }

    expect(lifted).toBeGreaterThan(0);
    expect(bent.slice(0, 5)).toEqual([]);
  });

  it("starts every flight on the landing orbit and ends it on the table shot", () => {
    const jumps: Array<string> = [];

    for (const framed of tableShots()) {
      for (const time of HERO_TIMES) {
        const hero = heroOrbit(time, { x: 0, y: -1 }, framed.aspect);

        for (const path of [undefined, "create", "join", "back"] as const) {
          for (const [blend, end] of [
            [0, hero],
            [1, framed],
          ] as const) {
            const flown = flightOrbit(hero, framed, blend, path);

            if (
              Math.abs(flown.dist - end.dist) > 1e-9 ||
              Math.abs(flown.height - end.height) > 1e-9
            ) {
              jumps.push(`${path ?? "no"} flight at ${blend}: ${framed.shot}`);
            }
          }
        }
      }
    }

    expect(jumps.slice(0, 5)).toEqual([]);
  }, 60_000);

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
