import { Box3, Vector3 } from "three";
import { isMesh } from "../guards";
import { HEAD, type Standing, STAND } from "../seating";
import type { Layout, Pointer, TableShot } from "../types";
import { PLINTH_RADIUS, WAYSTONE_RING } from "./round-table";

export interface Pose {
  az: number;
  dist: number;
  height: number;
  look: Vector3;
  fov: number;
  tallFov: number;
}

export function makePose(): Pose {
  return {
    az: 0,
    dist: 15,
    height: 12,
    look: new Vector3(),
    fov: 40,
    tallFov: 52,
  };
}

export function copyPose(out: Pose, from: Pose): Pose {
  out.az = from.az;
  out.dist = from.dist;
  out.height = from.height;
  out.look.copy(from.look);
  out.fov = from.fov;
  out.tallFov = from.tallFov;

  return out;
}

export function mixPose(out: Pose, a: Pose, b: Pose, t: number): Pose {
  const turn = wrap(b.az - a.az);

  out.az = a.az + turn * t;
  out.dist = a.dist + (b.dist - a.dist) * t;
  out.height = a.height + (b.height - a.height) * t;
  out.look.lerpVectors(a.look, b.look, t);
  out.fov = a.fov + (b.fov - a.fov) * t;
  out.tallFov = a.tallFov + (b.tallFov - a.tallFov) * t;

  return out;
}

export interface ShotInput {
  layout: Layout;
  standing: ReadonlyArray<Standing>;
  teamIds: ReadonlyArray<string>;
  youAz: number;
  cardCorners: ReadonlyArray<Vector3>;
  time: number;
  pointer: Pointer;
  namedId?: string | null;
  merlinId?: string | null;
  extents: FigureExtents;
  turn: PortraitTurn;
}

export interface Extent {
  top: number;
  reach: number;
  rings?: Float64Array;
}

const RESTING: Extent = { top: HEAD, reach: 1.1 };
const RING_STEP = 0.25;
const RING_COUNT = 23;
const SIDES = 16;
const RING_VALUES = RING_COUNT * SIDES;
const RING_INTERVAL = 0.25;
const EDGE = Array.from({ length: SIDES }, (_, d) => {
  const a = ((d + 0.5) * Math.PI * 2) / SIDES;

  return { cos: Math.cos(a), sin: Math.sin(a) };
});
const CORNER_SPREAD = Math.sin((Math.PI * 2) / SIDES);
const GROUND_POINTS = 8;

function bandOf(y: number): number {
  return Math.min(RING_COUNT - 2, Math.max(0, Math.floor(y / RING_STEP)));
}

function groundRing(reach: number): Float64Array {
  return new Float64Array(RING_VALUES).fill(
    reach * Math.cos(Math.PI / SIDES),
    0,
    SIDES,
  );
}

export class PortraitTurn {
  private chosen: number | null = null;

  of(you: Standing, standing: ReadonlyArray<Standing>): number {
    this.chosen ??= clearTurn(you, standing);

    return this.chosen;
  }

  forget(): void {
    this.chosen = null;
  }
}

interface ShownExtent {
  top: number;
  reach: number;
  rings?: Float64Array;
}

interface TrackedExtent {
  measured: Extent | null;
  rings: Float64Array | null;
  ringsOf: Standing["figure"] | null;
  ringsAt: number;
  shown: ShownExtent;
  time: number;
}

const EXTENT_EASE = 3;
const RING_EASE = 9;
const LONGEST_EASED_STEP = 0.5;

export class FigureExtents {
  private readonly known = new Map<string, TrackedExtent>();
  private readonly box = new Box3();
  private readonly vertex = new Vector3();
  private readonly bands = new Float64Array(RING_VALUES);
  private cut = false;

  of(s: Standing, time: number): Extent {
    const tracked = this.known.get(s.id);
    const before = tracked?.measured ?? null;
    const measured = this.measure(s, before);

    if (!tracked) {
      const from = measured ?? RESTING;
      const rings = measured ? this.measureRings(s, null, false) : null;
      const shown = { top: from.top, reach: from.reach, rings: rings?.slice() };

      this.known.set(s.id, {
        measured,
        rings,
        ringsOf: rings ? s.figure : null,
        ringsAt: time,
        shown,
        time,
      });

      return shown;
    }

    if (measured && measured !== before && this.ringsDue(tracked, s, time)) {
      tracked.rings = this.measureRings(s, tracked.rings, !this.cut);
      tracked.ringsOf = s.figure;
      tracked.ringsAt = time;
    }

    const goal = measured ?? RESTING;
    const step = time - tracked.time;
    const eased = !this.cut && step > 0 && step < LONGEST_EASED_STEP;
    const k = eased ? 1 - Math.exp(-step * EXTENT_EASE) : 1;
    const ringK = eased ? 1 - Math.exp(-step * RING_EASE) : 1;

    this.cut = false;

    const { shown, rings } = tracked;

    if (rings) {
      shown.rings ??= groundRing(shown.reach);

      for (let i = 0; i < RING_VALUES; i++) {
        const h = shown.rings[i] ?? 0;

        shown.rings[i] = h + ((rings[i] ?? 0) - h) * ringK;
      }
    }

    tracked.measured = measured;
    tracked.time = time;
    shown.top += (goal.top - shown.top) * k;
    shown.reach += (goal.reach - shown.reach) * k;

    return shown;
  }

  private ringsDue(tracked: TrackedExtent, s: Standing, time: number): boolean {
    return (
      this.cut ||
      !tracked.rings ||
      tracked.ringsOf !== s.figure ||
      time < tracked.ringsAt ||
      time - tracked.ringsAt >= RING_INTERVAL
    );
  }

  private measure(s: Standing, before: Extent | null): Extent | null {
    if (s.arrive < 1) {
      return before;
    }

    const box = this.box.setFromObject(s.figure.group);

    if (box.isEmpty() || box.max.y < RESTING.top / 2) {
      return before;
    }

    const reach = Math.max(
      box.max.x - s.at.x,
      s.at.x - box.min.x,
      box.max.z - s.at.z,
      s.at.z - box.min.z,
    );

    return {
      top: Math.max(before?.top ?? 0, box.max.y),
      reach: Math.max(before?.reach ?? 0, reach),
    };
  }

  private measureRings(
    s: Standing,
    into: Float64Array | null,
    keep: boolean,
  ): Float64Array {
    const { bands, vertex: v } = this;
    const rings = into ?? new Float64Array(RING_VALUES);

    bands.fill(0);
    s.figure.group.traverse((node) => {
      if (!isMesh(node)) {
        return;
      }

      const position = node.geometry.getAttribute("position");

      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
        const band = bandOf(v.y) * SIDES;
        const dx = v.x - s.at.x;
        const dz = v.z - s.at.z;

        for (let d = 0; d < SIDES; d++) {
          const e = EDGE[d] ?? { cos: 0, sin: 0 };
          const h = dx * e.cos + dz * e.sin;

          if (h > (bands[band + d] ?? 0)) {
            bands[band + d] = h;
          }
        }
      }
    });

    for (let i = 0; i < RING_VALUES; i++) {
      const h = Math.max(
        bands[i] ?? 0,
        i >= SIDES ? (bands[i - SIDES] ?? 0) : 0,
      );

      rings[i] = keep ? Math.max(rings[i] ?? 0, h) : h;
    }

    return rings;
  }

  settle(): void {
    this.cut = true;
  }

  keep(ids: ReadonlySet<string>): void {
    for (const id of this.known.keys()) {
      if (!ids.has(id)) {
        this.known.delete(id);
      }
    }
  }
}

interface Close {
  back: number;
  height: number;
  lookY: number;
  turn: number;
}

const NAMED_CLOSE: Record<"phone" | "wide", Close> = {
  phone: { back: 7.7, height: 3.28, lookY: 2.36, turn: 0.42 },
  wide: { back: 6.25, height: 3.28, lookY: 2.36, turn: 0.42 },
};

const MERLIN_CLOSE: Record<"phone" | "wide", Close> = {
  phone: { back: 8.2, height: 3.85, lookY: 2.51, turn: -0.42 },
  wide: { back: 6.5, height: 3.85, lookY: 2.51, turn: -0.42 },
};

export const WIDE_LOOK = new Vector3(0, 3.52, 0);

function closeOn(out: Pose, s: Standing, close: Close, phone: boolean): Pose {
  const ux = Math.cos(s.angle);
  const uz = Math.sin(s.angle);
  const ix = -ux * Math.cos(close.turn) + uz * Math.sin(close.turn);
  const iz = -uz * Math.cos(close.turn) - ux * Math.sin(close.turn);
  const cx = s.at.x + ix * close.back;
  const cz = s.at.z + iz * close.back;

  out.az = Math.atan2(cx, cz);
  out.dist = Math.hypot(cx, cz);
  out.height = close.height;
  out.look.set(s.at.x, close.lookY, s.at.z);
  out.fov = phone ? 46 : 40;
  out.tallFov = phone ? 56 : 50;

  return out;
}

const RIM_POINTS = 16;
const TABLE_RIM: ReadonlyArray<FitPoint> = Array.from(
  { length: RIM_POINTS },
  (_, i) => {
    const a = (i * Math.PI * 2) / RIM_POINTS;

    return {
      p: new Vector3(
        Math.sin(a) * PLINTH_RADIUS,
        0.04,
        Math.cos(a) * PLINTH_RADIUS,
      ),
      top: 10,
      bottom: 10,
      side: 10,
    };
  },
);

const WAYSTONE_HALF_WIDTH = 0.55;
const WAYSTONE_TOP = 1.25;
const WAYSTONE_RIM: ReadonlyArray<FitPoint> = [0, WAYSTONE_TOP].flatMap((y) =>
  Array.from({ length: RIM_POINTS }, (_, i) => {
    const a = (i * Math.PI * 2) / RIM_POINTS;
    const r = WAYSTONE_RING + WAYSTONE_HALF_WIDTH;

    return {
      p: new Vector3(Math.sin(a) * r, y, Math.cos(a) * r),
      top: 12,
      bottom: 12,
      side: 12,
    };
  }),
);

const TAG_H = 22;
const TAG_HALF_W = 46;

export function shotPose(out: Pose, shot: TableShot, input: ShotInput): Pose {
  const { layout, standing, youAz, time, pointer } = input;
  const phone = layout.width < 640;
  const sway = Math.sin(time * 0.06) * 0.035 + pointer.x * 0.06;

  switch (shot) {
    case "role": {
      const back = phone ? 5.4 : 5.6;
      const side = phone ? 1.2 : 1.9;
      const out_ = STAND + back;
      const ax = Math.sin(youAz) * out_ + Math.cos(youAz) * side;
      const az_ = Math.cos(youAz) * out_ - Math.sin(youAz) * side;

      out.az = Math.atan2(ax, az_) + sway * 0.5;
      out.dist = Math.hypot(ax, az_);
      out.height = (phone ? 6.2 : 5.8) + pointer.y * 0.3;
      out.look.set(-Math.sin(youAz) * 2.6, 2.0, -Math.cos(youAz) * 2.6);
      out.fov = phone ? 50 : 46;
      out.tallFov = phone ? 60 : 56;

      return out;
    }

    case "table": {
      const figures = [
        ...figurePoints(standing, () => true),
        ...bodyPoints(standing),
      ];
      const points =
        phone || layout.aspect < 1
          ? [...figures, ...TABLE_RIM]
          : [...figures, ...WAYSTONE_RIM];

      return fitPose(out, points, {
        layout,
        az: youAz + sway,
        elevation: phone ? 0.72 : 0.98,
        fov: phone ? 30 : 26,
        tallFov: phone ? 40 : 36,
        lift: 1.4,
      });
    }

    case "team": {
      const team = new Set(input.teamIds);
      const members = standing.filter((s) => team.has(s.id));

      if (!members.length) {
        return shotPose(out, "table", input);
      }

      let cx = 0;
      let cz = 0;

      for (const s of members) {
        cx += s.at.x / members.length;
        cz += s.at.z / members.length;
      }

      const az =
        Math.hypot(cx, cz) > 1.6 ? Math.atan2(-cx, -cz) : youAz + sway * 0.5;

      return fitPose(
        out,
        figurePoints(members, () => true),
        {
          layout,
          az,
          elevation: phone ? 0.8 : 0.66,
          fov: phone ? 36 : 30,
          tallFov: phone ? 46 : 42,
          lift: 1.6,
        },
      );
    }

    case "portrait": {
      const you = standing.find((s) => s.isYou);

      if (!you) {
        return shotPose(out, "table", input);
      }

      const turn = input.turn.of(you, standing) + pointer.x * 0.04;
      const ux = Math.cos(you.angle);
      const uz = Math.sin(you.angle);
      const extent = input.extents.of(you, input.time);

      return fitPose(out, portraitPoints(you, extent), {
        layout,
        az: Math.atan2(
          -ux * Math.cos(turn) + uz * Math.sin(turn),
          -uz * Math.cos(turn) - ux * Math.sin(turn),
        ),
        elevation: (phone ? 0.25 : 0.23) + pointer.y * 0.02,
        fov: phone ? 46 : 40,
        tallFov: phone ? 56 : 50,
        lift: extent.top / 2,
      });
    }

    case "named": {
      const who = standing.find((s) => s.id === input.namedId);

      return who
        ? closeOn(out, who, NAMED_CLOSE[phone ? "phone" : "wide"], phone)
        : shotPose(out, "wide", input);
    }

    case "merlin": {
      const who = standing.find((s) => s.id === input.merlinId);

      return who
        ? closeOn(out, who, MERLIN_CLOSE[phone ? "phone" : "wide"], phone)
        : shotPose(out, "wide", input);
    }

    case "wide": {
      out.az = 0;
      out.dist = phone ? 21 : 14.8;
      out.height = 6.35;
      out.look.copy(WIDE_LOOK);
      out.fov = phone ? 46 : 40;
      out.tallFov = phone ? 56 : 50;

      return out;
    }

    case "cards": {
      const points = input.cardCorners.map((p) => ({
        p,
        top: 0.3,
        bottom: 0.2,
        side: 0.3,
      }));

      return fitPose(out, points, {
        layout,
        az: youAz + sway * 0.4,
        elevation: phone ? 1.12 : 1.04,
        fov: phone ? 38 : 32,
        tallFov: phone ? 48 : 44,
        lift: TABLE_Y,
        fraction: true,
      });
    }
  }
}

const TABLE_Y = 1.12;
const BODY_MARGIN = { top: 6, bottom: 16, side: 12 };
const BODY_RING: ReadonlyArray<Vector3> = [0, HEAD].flatMap((y) =>
  Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI * 2) / 8;

    return new Vector3(
      Math.cos(a) * RESTING.reach,
      y,
      Math.sin(a) * RESTING.reach,
    );
  }),
);

function bodyPoints(standing: ReadonlyArray<Standing>): Array<FitPoint> {
  return standing.flatMap((s) =>
    BODY_RING.map((offset) => ({
      p: offset.clone().add(s.at),
      ...BODY_MARGIN,
    })),
  );
}

interface FitPoint {
  p: Vector3;
  top: number;
  bottom: number;
  side: number;
}

function figurePoints(
  standing: ReadonlyArray<Standing>,
  keep: (s: Standing) => boolean,
): Array<FitPoint> {
  const out: Array<FitPoint> = [];

  for (const s of standing) {
    if (!keep(s)) {
      continue;
    }

    out.push(
      { p: s.at.clone(), top: 6, bottom: 10, side: 26 },
      {
        p: s.at.clone().setY(HEAD),
        top: TAG_H,
        bottom: 0,
        side: TAG_HALF_W,
      },
    );
  }

  return out;
}

const PORTRAIT_TURNS: ReadonlyArray<{ freeArc: number; turn: number }> = [
  { freeArc: 1.5, turn: 0.62 },
  { freeArc: 0.9, turn: 0.4 },
];

const WEDGED_TURN = 0.3;

function clearTurn(you: Standing, standing: ReadonlyArray<Standing>): number {
  let below = Math.PI;
  let above = Math.PI;

  for (const other of standing) {
    if (other.id === you.id) {
      continue;
    }

    const apart = Math.atan2(
      Math.sin(other.angle - you.angle),
      Math.cos(other.angle - you.angle),
    );

    if (apart < 0) {
      below = Math.min(below, -apart);
    } else {
      above = Math.min(above, apart);
    }
  }

  const freeArc = Math.max(above, below);
  const turn =
    PORTRAIT_TURNS.find((t) => freeArc > t.freeArc)?.turn ?? WEDGED_TURN;

  return above > below ? -turn : turn;
}

const PORTRAIT_MARGIN = { top: 18, bottom: 14, side: 14 };

class Outline {
  readonly points: Array<FitPoint> = [];
  private readonly pool: Array<FitPoint> = [];

  clear(): void {
    this.points.length = 0;
  }

  add(x: number, y: number, z: number): void {
    const n = this.points.length;
    let point = this.pool[n];

    if (!point) {
      point = { p: new Vector3(), ...PORTRAIT_MARGIN };
      this.pool.push(point);
    }

    point.p.set(x, y, z);
    this.points.push(point);
  }
}

const outline = new Outline();

function portraitPoints(you: Standing, extent: Extent): Array<FitPoint> {
  const { x, z } = you.at;

  outline.clear();

  if (extent.rings) {
    addRings(x, z, extent.top, extent.rings);
  } else {
    for (let i = 0; i < GROUND_POINTS; i++) {
      const a = (i * Math.PI * 2) / GROUND_POINTS;

      outline.add(
        x + Math.cos(a) * extent.reach,
        0,
        z + Math.sin(a) * extent.reach,
      );
    }
  }

  outline.add(x, extent.top, z);

  return outline.points;
}

function reaches(rings: Float64Array, at: number): boolean {
  for (let d = at; d < at + SIDES; d++) {
    if ((rings[d] ?? 0) > 0) {
      return true;
    }
  }

  return false;
}

function addRings(
  x: number,
  z: number,
  top: number,
  rings: Float64Array,
): void {
  for (let k = 0; k < RING_COUNT; k++) {
    const at = k * SIDES;

    if (!reaches(rings, at)) {
      continue;
    }

    const y = Math.min(k * RING_STEP, top);

    for (let i = 0; i < SIDES; i++) {
      const a = EDGE[(i + SIDES - 1) % SIDES] ?? { cos: 0, sin: 0 };
      const b = EDGE[i] ?? a;
      const ha = rings[at + ((i + SIDES - 1) % SIDES)] ?? 0;
      const hb = rings[at + i] ?? 0;

      outline.add(
        x + (ha * b.sin - hb * a.sin) / CORNER_SPREAD,
        y,
        z + (a.cos * hb - b.cos * ha) / CORNER_SPREAD,
      );
    }
  }
}

const UP = new Vector3(0, 1, 0);

function fitPose(
  out: Pose,
  points: ReadonlyArray<FitPoint>,
  options: {
    layout: Layout;
    az: number;
    elevation: number;
    fov: number;
    tallFov: number;
    lift: number;
    fraction?: boolean;
  },
): Pose {
  const { layout, az, elevation } = options;
  const vfov = layout.aspect < 1 ? options.tallFov : options.fov;
  const tanV = Math.tan(((vfov / 2) * Math.PI) / 180);
  const tanH = tanV * layout.aspect;
  const toCam = new Vector3(
    Math.sin(az) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(az) * Math.cos(elevation),
  );
  const forward = toCam.clone().negate();
  const right = new Vector3().crossVectors(forward, UP).normalize();
  const up = new Vector3().crossVectors(right, forward);
  const look = new Vector3();

  for (const { p } of points) {
    look.add(p);
  }

  look.divideScalar(Math.max(1, points.length)).setY(options.lift);
  const w = Math.max(1, layout.width);
  const h = Math.max(1, layout.height);
  const limit = (px: number, size: number) =>
    Math.max(0.2, 1 - (options.fraction ? px * 2 : (px * 2) / size));
  const q = new Vector3();
  let distance = 10;

  for (let pass = 0; pass < 3; pass++) {
    distance = 4;

    for (const pt of points) {
      q.copy(pt.p).sub(look);
      const x = q.dot(right);
      const y = q.dot(up);
      const along = q.dot(forward);
      const side = limit(pt.side, w);

      distance = Math.max(distance, Math.abs(x) / (tanH * side) - along);

      if (y > 0) {
        distance = Math.max(distance, y / (tanV * limit(pt.top, h)) - along);
      } else {
        distance = Math.max(
          distance,
          -y / (tanV * limit(pt.bottom, h)) - along,
        );
      }
    }

    if (pass === 2) {
      break;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const pt of points) {
      q.copy(pt.p).sub(look);
      const depth = distance + q.dot(forward);
      const x = q.dot(right) / (depth * tanH);
      const y = q.dot(up) / (depth * tanV);
      const sx = 1 - limit(pt.side, w);

      minX = Math.min(minX, x - sx);
      maxX = Math.max(maxX, x + sx);
      minY = Math.min(minY, y - (1 - limit(pt.bottom, h)));
      maxY = Math.max(maxY, y + (1 - limit(pt.top, h)));
    }

    const shiftX = ((minX + maxX) / 2) * distance * tanH;
    const shiftY = ((minY + maxY) / 2) * distance * tanV;

    look.addScaledVector(right, shiftX).addScaledVector(up, shiftY);
  }

  const camera = look.clone().addScaledVector(toCam, distance);

  out.az = Math.atan2(camera.x, camera.z);
  out.dist = Math.hypot(camera.x, camera.z);
  out.height = camera.y;
  out.look.copy(look);
  out.fov = options.fov;
  out.tallFov = options.tallFov;

  return out;
}

function wrap(a: number): number {
  const t = (a + Math.PI) % (Math.PI * 2);

  return (t < 0 ? t + Math.PI * 2 : t) - Math.PI;
}
