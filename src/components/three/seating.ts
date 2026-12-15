import {
  AdditiveBlending,
  Box3,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  type IUniform,
  LinearFilter,
  type Object3D,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  Vector3,
} from "three";
import { avatarKey } from "@/shared/avatar";
import {
  EmblemTextures,
  figure,
  type Figure,
  type FigureMotion,
} from "./avatar";
import { at as nth } from "./guards";
import type { Bin } from "./kit";
import type { Palette } from "./palette";
import { defaults, type SceneSettings } from "./scene-settings";
import { groundY } from "./scenes/vale";
import type { TablePlayer } from "./types";

export const STAND = 5.2;
const SCALE = 2.05;

export const HEAD = 2.15 * SCALE;
const RISE = 0.9;
const STAGGER = 0.5;
const SHADOW_SIZE = 2.7;
const SHADOW_LIFT_FADE = 0.6;
const SHADOW_GAP = 0.02;
const GROUND_STEP = 0.25;
const BOB = 0.018;
const BODY_SWAY = 0.12;
const HEAD_TURN = 0.12;

function contactShadowTexture(bin: Bin): DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.min(
        1,
        Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2,
      );
      const i = (y * size + x) * 4;

      data.fill(255, i, i + 3);
      data[i + 3] = Math.round((1 - d) ** 1.3 * 255);
    }
  }

  const texture = bin.add(new DataTexture(data, size, size));

  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;

  return texture;
}

interface Seat {
  player: TablePlayer;
  look: string;
  figure: Figure;
  floor: number;
  arrive: number;
  delay: number;
  leaving: boolean;
  seat: number;
  phase: number;
  head: Vector3;
}

export interface Standing {
  id: string;
  isYou: boolean;
  angle: number;
  at: Vector3;
  arrive: number;
  figure: Figure;
}

interface RingLook {
  level: number;
  scale: number;
}

export interface Posable {
  figure: Figure;
  floor: number;
  arrive: number;
  phase: number;
}

export function poseSeated(
  seat: Posable,
  angle: number,
  time: number,
  settings: SceneSettings,
  move: FigureMotion | null = null,
): number {
  const t = seat.arrive;
  const k = 1.6;
  const eased = t >= 1 ? 1 : 1 + (k + 1) * (t - 1) ** 3 + k * (t - 1) ** 2;
  const g = seat.figure.group;
  const sway = t * settings.sway;
  const bob = Math.sin(time * 1.6 + seat.phase) * BOB * sway;
  const size = Math.max(
    0.001,
    SCALE * Math.min(1.05, eased) * (move?.scale ?? 1),
  );

  seat.figure.poseHead(
    settings.head,
    Math.sin(time * 0.71 + seat.phase) * HEAD_TURN * sway,
  );

  g.position.y = seat.floor + risen(eased) + (move?.lift ?? 0);
  g.scale.set(size, size * (1 + bob / HEAD), size);
  g.rotation.set(
    move?.tilt ?? 0,
    Math.atan2(-Math.cos(angle), -Math.sin(angle)) +
      Math.sin(time * 0.45 + seat.phase) * BODY_SWAY * sway +
      (move?.spin ?? 0),
    0,
    "YXZ",
  );

  return eased;
}

interface Posed {
  eased: number;
  move: FigureMotion | null;
}

interface SeatState {
  present: boolean;
  ready: boolean;
  away: boolean;
  arrive: number;
}

export class Seating {
  private seats = new Map<string, Seat>();
  private emblems: EmblemTextures;
  private columnMat: ShaderMaterial;
  private columnGeo: CylinderGeometry;
  private ringGeo: RingGeometry;
  private ringMats: Array<MeshBasicMaterial> = [];
  private columns: Array<Mesh> = [];
  private columnLevels: Array<IUniform<number>> = [];
  private rings: Array<Mesh> = [];
  private shadows: Array<Mesh> = [];
  private first = true;
  private ghosts = 0;
  private anchorMap = new Map<string, Vector3>();
  ringLook: ((id: string) => RingLook) | null = null;
  motion: ((id: string) => FigureMotion | null) | null = null;
  settings: SceneSettings = defaults;

  constructor(
    private p: Palette,
    bin: Bin,
    private parent: Object3D,
    private angles: ReadonlyArray<number>,
    private startSeat: number,
  ) {
    this.emblems = new EmblemTextures(bin);
    this.columnGeo = bin.add(new CylinderGeometry(0.55, 0.75, 5, 24, 1, true));
    this.columnGeo.translate(0, 2.5, 0);
    this.columnMat = bin.add(
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        uniforms: { uColor: { value: p.window.clone() }, uLevel: { value: 0 } },
        vertexShader: /* glsl */ `
          varying float vY;
          void main() { vY = position.y / 5.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uLevel; varying float vY;
          void main() { gl_FragColor = vec4(uColor * 1.8, (1.0 - vY) * uLevel); }
        `,
      }),
    );
    this.ringGeo = bin.add(new RingGeometry(0.62, 0.78, 40));
    const shadowGeo = bin.add(new PlaneGeometry(SHADOW_SIZE, SHADOW_SIZE));
    const shadowMat = bin.add(
      new MeshBasicMaterial({
        map: contactShadowTexture(bin),
        color: p.outline,
        transparent: true,
        depthWrite: false,
      }),
    );

    angles.forEach((a) => {
      const at = new Vector3(Math.cos(a) * STAND, 0.04, Math.sin(a) * STAND);
      const shadow = new Mesh(shadowGeo, shadowMat);

      shadow.position
        .copy(at)
        .setY(highestGround(at.x, at.z, SHADOW_SIZE / 2) + SHADOW_GAP);
      shadow.rotation.x = -Math.PI / 2;
      shadow.renderOrder = -1;
      shadow.visible = false;
      parent.add(shadow);
      this.shadows.push(shadow);
      const columnMaterial = this.columnMat.clone();
      const level: IUniform<number> = { value: 0 };

      columnMaterial.uniforms.uLevel = level;
      const column = new Mesh(this.columnGeo, columnMaterial);

      bin.add(columnMaterial);
      column.position.copy(at);
      column.visible = false;
      parent.add(column);
      this.columns.push(column);
      this.columnLevels.push(level);
      const ringMat = bin.add(
        new MeshBasicMaterial({
          color: p.gold.clone().multiplyScalar(1.6),
          transparent: true,
          opacity: 0,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      const ring = new Mesh(this.ringGeo, ringMat);

      ring.rotation.x = -Math.PI / 2;
      ring.position.copy(at);
      parent.add(ring);
      this.rings.push(ring);
      this.ringMats.push(ringMat);
    });
  }

  set(players: ReadonlyArray<TablePlayer>): void {
    const list = players.slice(0, this.angles.length);
    const keep = new Set(list.map((p) => p.id));

    for (const [id, seat] of this.seats) {
      if (!keep.has(id)) {
        seat.leaving = true;
      }
    }

    const kept = new Set<number>();
    const leavingSeats = new Set<number>();

    for (const seat of this.seats.values()) {
      (seat.leaving ? leavingSeats : kept).add(seat.seat);
    }

    const n = this.angles.length;

    const seatFor = (index: number, wanted = (this.startSeat + index) % n) => {
      for (const avoid of [true, false]) {
        for (let k = 0; k < n; k++) {
          const at = (wanted + k) % n;

          if (!kept.has(at) && !(avoid && leavingSeats.has(at))) {
            return at;
          }
        }
      }

      return wanted;
    };

    list.forEach((player, index) => {
      const look = avatarKey(player.avatar);
      const existing = this.seats.get(player.id);

      if (existing && !existing.leaving) {
        existing.player = player;

        if (existing.look !== look) {
          this.parent.remove(existing.figure.group);
          existing.figure.dispose();
          existing.figure = this.place(player, existing.seat);
          existing.look = look;
        }

        existing.figure.setAway(!player.connected);

        return;
      }

      if (existing) {
        this.parent.remove(existing.figure.group);
        existing.figure.dispose();
        this.seats.delete(player.id);
        leavingSeats.delete(existing.seat);
      }

      const wanted = (this.startSeat + index) % n;

      if (player.isYou) {
        const holder = [...this.seats.values()].find(
          (s) => !s.leaving && s.seat === wanted,
        );

        if (holder) {
          this.seats.set(`${holder.player.id}\u0000${this.ghosts++}`, {
            ...holder,
            leaving: true,
            head: new Vector3(),
          });
          kept.delete(wanted);
          leavingSeats.add(wanted);
          const to = seatFor(index, (wanted + 1) % n);

          kept.add(to);
          holder.seat = to;
          holder.figure = this.place(holder.player, to);
          holder.floor = floorOf(holder.figure);
          holder.figure.setAway(!holder.player.connected);
          holder.arrive = 0;
          holder.delay = 0;
        }
      }

      const seatIndex =
        player.isYou && !kept.has(wanted) ? wanted : seatFor(index);

      kept.add(seatIndex);
      const made = this.place(player, seatIndex);

      made.setAway(!player.connected);
      this.seats.set(player.id, {
        player,
        look,
        figure: made,
        floor: floorOf(made),
        arrive: 0,
        delay: this.first ? index * STAGGER : 0,
        leaving: false,
        seat: seatIndex,
        phase: index * 1.7,
        head: new Vector3(),
      });
    });
    this.first = false;
  }

  private place(player: TablePlayer, seat: number): Figure {
    const made = figure(this.p, player.avatar, this.emblems);
    const a = nth(this.angles, seat);

    made.group.position.set(Math.cos(a) * STAND, 0, Math.sin(a) * STAND);
    made.group.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
    made.group.scale.setScalar(0.001);
    this.parent.add(made.group);

    return made;
  }

  settle(): void {
    for (const seat of this.seats.values()) {
      seat.delay = 0;
      seat.arrive = seat.leaving ? 0 : 1;
    }

    this.sweep();
    this.pose(0);
  }

  update(dt: number, time: number): void {
    for (const seat of this.seats.values()) {
      if (seat.delay > 0) {
        seat.delay = Math.max(0, seat.delay - dt);
        continue;
      }

      const step = dt / RISE;

      seat.arrive = seat.leaving
        ? Math.max(0, seat.arrive - step)
        : Math.min(1, seat.arrive + step);
    }

    this.sweep();
    this.pose(time);
  }

  private sweep(): void {
    for (const [id, seat] of this.seats) {
      if (seat.leaving && seat.arrive <= 0) {
        this.parent.remove(seat.figure.group);
        seat.figure.dispose();
        this.seats.delete(id);
      }
    }
  }

  private pose(time: number): void {
    const bySeat = new Map<number, Seat>();

    for (const seat of this.seats.values()) {
      const there = bySeat.get(seat.seat);

      if (!there || there.leaving) {
        bySeat.set(seat.seat, seat);
      }
    }

    this.anchorMap.clear();

    for (const seat of this.seats.values()) {
      if (bySeat.get(seat.seat) !== seat) {
        this.poseFigure(seat, time);
      }
    }

    this.angles.forEach((_, i) => {
      const seat = bySeat.get(i);
      const column = nth(this.columns, i);
      const level = nth(this.columnLevels, i);
      const ringMat = nth(this.ringMats, i);
      const shadow = nth(this.shadows, i);

      if (!seat) {
        shadow.visible = false;
        column.visible = false;
        ringMat.opacity = 0;

        return;
      }

      const t = seat.arrive;
      const { eased, move } = this.poseFigure(seat, time);
      const g = seat.figure.group;
      const shadowScale =
        t *
        (move?.scale ?? 1) *
        (1 - Math.min(1, (move?.lift ?? 0) * SHADOW_LIFT_FADE));

      shadow.visible = shadowScale > 0.001;
      shadow.scale.setScalar(Math.max(0.001, shadowScale));
      const flash = t > 0 && t < 1 ? Math.sin(t * Math.PI) : 0;

      column.visible = flash > 0.01;
      level.value = flash * 0.55;
      const { ready, connected } = seat.player;
      const pulse = 0.85 + 0.15 * Math.sin(time * 2 + seat.phase);
      const look = this.ringLook?.(seat.player.id);
      const ring = nth(this.rings, i);

      if (look) {
        ringMat.opacity = look.level * (0.88 + 0.12 * pulse) * t;
        ring.scale.setScalar(look.scale);
      } else {
        ringMat.opacity = !connected ? 0 : ready ? 0.75 * pulse * t : 0.18 * t;
        ring.scale.setScalar(1);
      }

      if (t > 0.05) {
        this.anchorMap.set(
          seat.player.id,
          seat.head.set(
            g.position.x,
            risen(eased) + HEAD * Math.min(1, eased),
            g.position.z,
          ),
        );
      }
    });
  }

  private poseFigure(seat: Seat, time: number): Posed {
    const move = this.motion?.(seat.player.id) ?? null;
    const eased = poseSeated(
      seat,
      nth(this.angles, seat.seat),
      time,
      this.settings,
      move,
    );

    return { eased, move };
  }

  state(seatIndex: number): SeatState {
    for (const seat of this.seats.values()) {
      if (seat.seat === seatIndex && !seat.leaving) {
        return {
          present: true,
          ready: seat.player.ready,
          away: !seat.player.connected,
          arrive: seat.arrive,
        };
      }
    }

    return { present: false, ready: false, away: false, arrive: 0 };
  }

  standing(): Array<Standing> {
    const out: Array<Standing> = [];

    for (const seat of this.seats.values()) {
      if (seat.leaving) {
        continue;
      }

      const a = nth(this.angles, seat.seat);

      out.push({
        id: seat.player.id,
        isYou: seat.player.isYou,
        angle: a,
        at: new Vector3(Math.cos(a) * STAND, 0, Math.sin(a) * STAND),
        arrive: seat.arrive,
        figure: seat.figure,
      });
    }

    return out.sort((x, y) => x.angle - y.angle);
  }

  anchors(): ReadonlyMap<string, Vector3> {
    return this.anchorMap;
  }

  seated(): number {
    let n = 0;

    for (const seat of this.seats.values()) {
      if (!seat.leaving && seat.arrive >= 0.999) {
        n++;
      }
    }

    return n;
  }

  dispose(): void {
    for (const seat of this.seats.values()) {
      seat.figure.dispose();
    }

    this.seats.clear();
  }
}

function highestGround(x: number, z: number, radius: number): number {
  const steps = Math.ceil(radius / GROUND_STEP);
  let highest = groundY(x, z);

  for (let u = -steps; u <= steps; u++) {
    for (let v = -steps; v <= steps; v++) {
      if (u * u + v * v <= steps * steps) {
        highest = Math.max(
          highest,
          groundY(x + (u * radius) / steps, z + (v * radius) / steps),
        );
      }
    }
  }

  return highest;
}

function floorOf(made: Figure): number {
  const g = made.group;

  g.updateMatrixWorld(true);
  const lowest = new Box3().setFromObject(g, true).min.y;

  return (
    groundY(g.position.x, g.position.z) -
    ((lowest - g.position.y) / g.scale.y) * SCALE
  );
}

function risen(eased: number): number {
  return (1 - eased) * -1.4;
}
