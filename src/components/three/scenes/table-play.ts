import {
  AdditiveBlending,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  type IUniform,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  type PerspectiveCamera,
  PlaneGeometry,
  Ray,
  RingGeometry,
  ShaderMaterial,
  type Sprite,
  SRGBColorSpace,
  type Texture,
  Vector3,
} from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import type { QuestCard } from "@/shared/views";
import { at as nth } from "../guards";
import { type Bin, glowSprite, glowTexture } from "../kit";
import type { Palette } from "../palette";
import { HEAD, type Seating, type Standing, STAND } from "../seating";
import {
  CARD_H,
  CARD_W,
  crownMesh,
  drawCard,
  hitCylinder,
} from "./table-play-art";
import type { Layout, StrikeLook, TablePlay } from "../types";

const MARK_MOVE = 0.32;
const MARK_STRIKE = 0.42;
const MARK_CALM = 0.6;
const MARK_DASHES = 12;
const WAIT_RADIUS = 1.25;
const WAIT_BREATH = 4;
const POOL_RADIUS = 2.1;
const POOL_LIFT = 0.24;
const POOL_GROW = 0.42;
const POOL_FADE = 0.2;

export const EVIL_POOL_OPACITY = { good: 0.6, evil: 0.7 } as const;

const TABLE_TOP = 1.12;
const CARD_ARC = 2.05;
const CARD_GAP = 0.05;
const CARD_STEP = (() => {
  const inner = CARD_ARC - CARD_H / 2;
  const half = CARD_W / 2;

  return (
    Math.asin((half + CARD_GAP) / Math.hypot(inner, half)) +
    Math.atan2(half, inner)
  );
})();
const CARD_LAND = 0.55;
const CARD_STAGGER = 0.16;
const CARD_FLIP = 0.35;
const GLOW_FADE = 0.35;
const CROWN_FLIGHT = 0.6;
const CROWN_ARC = 0.9;
const LINE_Y = 1.95;
const HIT_TOP = HEAD - 0.2;
const HIT_MIN_PX = 44;

interface Card {
  group: Group;
  flipper: Group;
  front: Mesh;
  face: QuestCard | null;
  land: number;
  flip: number;
  delay: number;
}

interface Glow {
  level: number;
  column: Mesh;
  levelUniform: IUniform<number>;
}

export class TablePlayView {
  private play: TablePlay | null = null;
  private glows = new Map<string, Glow>();
  private columnGeo: CylinderGeometry;
  private columnMat: ShaderMaterial;
  private teamColor: Color;
  private crown: Group;
  private crownLevel = 0;
  private crownAt = new Vector3();
  private crownFrom = new Vector3();
  private crownFlight = 1;
  private crownFor: string | null = null;
  private line: Line2;
  private lineGeo: LineGeometry | null = null;
  private lineMat: LineMaterial;
  private lineKey = "";
  private lineIds: Array<string> = [];
  private lineLevel = 0;
  private nodes: Array<Sprite> = [];
  private cards: Array<Card> = [];
  private cardKey = "";
  private cardsLevel = 0;
  private textures: Partial<Record<QuestCard | "back", CanvasTexture>> = {};
  private cardGeo: PlaneGeometry;
  private backMat: MeshBasicMaterial | null = null;
  private faceMats: Partial<Record<QuestCard, MeshBasicMaterial>> = {};
  private group = new Group();
  private mark = new Group();
  private markDashes = new Group();
  private markSolid: Mesh;
  private markMat: MeshBasicMaterial;
  private markAt = new Vector3();
  private markFor: string | null = null;
  private markLevel = 0;
  private markMove = 1;
  private markStrike = 1;
  private markCalm = 0;
  private markFrom = new Vector3();
  private waitRing: Mesh;
  private waitMat: MeshBasicMaterial;
  private waitLevel = 0;
  private poolGeo: CircleGeometry | null = null;
  private poolMat: MeshBasicMaterial | null = null;
  private poolTexture: Texture | null = null;
  private pools = new Map<string, Mesh>();
  private poolIds: ReadonlyArray<string> = [];
  private poolLevel = 0;
  private poolPeak: number = EVIL_POOL_OPACITY.good;
  private youAngle = Math.PI * 1.5;
  private yourId: string | null = null;

  constructor(
    private p: Palette,
    private bin: Bin,
    parent: Object3D,
    private seating: Seating,
    private font = "serif",
  ) {
    parent.add(this.group);
    this.teamColor = p["star-blue"].clone();

    this.columnGeo = bin.add(new CylinderGeometry(0.95, 1.1, 5.4, 28, 1, true));
    this.columnGeo.translate(0, 2.7, 0);
    this.columnMat = bin.add(
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        uniforms: {
          uColor: { value: p["star-blue"].clone() },
          uLevel: { value: 0 },
        },
        vertexShader: /* glsl */ `
          varying float vY; varying vec3 vNormal; varying vec3 vView;
          void main() {
            vY = position.y / 5.4;
            vec4 world = modelMatrix * vec4(position, 1.0);
            vNormal = normalize(mat3(modelMatrix) * normal);
            vView = normalize(cameraPosition - world.xyz);
            gl_Position = projectionMatrix * viewMatrix * world;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uLevel;
          varying float vY; varying vec3 vNormal; varying vec3 vView;
          void main() {
            float edge = 1.0 - abs(dot(normalize(vNormal), normalize(vView)));
            float a = pow(1.0 - vY, 1.6) * (0.35 + 0.65 * edge) * uLevel;
            gl_FragColor = vec4(uColor * 1.2, a * 0.26);
          }
        `,
      }),
    );

    this.crown = crownMesh(bin, p);
    this.crown.name = "crown";
    this.crown.visible = false;
    this.group.add(this.crown);

    this.lineMat = bin.add(
      new LineMaterial({
        vertexColors: true,
        linewidth: 3.5,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        worldUnits: false,
      }),
    );
    this.line = new Line2(new LineGeometry(), this.lineMat);
    this.line.visible = false;
    this.line.frustumCulled = false;
    this.group.add(this.line);

    const halo = glowTexture(bin, 2.4);

    for (let i = 0; i < 10; i++) {
      const node = glowSprite(bin, halo, p["star-blue"], 0.9, 0);

      node.visible = false;
      this.nodes.push(node);
      this.group.add(node);
    }

    this.cardGeo = bin.add(new PlaneGeometry(CARD_W, CARD_H));

    this.markMat = bin.add(
      new MeshBasicMaterial({
        color: p.mark,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        opacity: 0,
      }),
    );
    const dash = bin.add(
      new RingGeometry(0.86, 1.0, 6, 1, 0, ((Math.PI * 2) / MARK_DASHES) * 0.6),
    );

    for (let i = 0; i < MARK_DASHES; i++) {
      const piece = new Mesh(dash, this.markMat);

      piece.rotation.z = (i * Math.PI * 2) / MARK_DASHES;
      this.markDashes.add(piece);
    }

    this.markSolid = new Mesh(
      bin.add(new RingGeometry(0.84, 1.02, 48)),
      this.markMat,
    );
    this.mark.add(this.markDashes, this.markSolid);
    this.mark.rotation.x = -Math.PI / 2;
    this.mark.name = "assassin-mark";
    this.mark.visible = false;
    this.group.add(this.mark);

    this.waitMat = bin.add(
      new MeshBasicMaterial({
        color: p["fire-glow"],
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        opacity: 0,
      }),
    );
    this.waitRing = new Mesh(
      bin.add(new RingGeometry(WAIT_RADIUS - 0.06, WAIT_RADIUS, 64)),
      this.waitMat,
    );
    this.waitRing.rotation.x = -Math.PI / 2;
    this.waitRing.position.set(0, TABLE_TOP + 0.04, 0);
    this.waitRing.name = "waiting-ring";
    this.waitRing.visible = false;
    this.group.add(this.waitRing);
  }

  set(play: TablePlay | null): void {
    this.play = play;

    if (play?.skipped) {
      this.crownFor = play.leaderId;
      this.crownFlight = 1;
    }

    const cards = play?.cards ?? null;
    const key = cards ? cards.join(",") : "";

    if (key !== this.cardKey) {
      const fresh = !this.cardKey;

      this.cardKey = key;
      this.layCards(cards ?? [], fresh);
    }
  }

  active(): boolean {
    return this.play !== null;
  }

  youId(): string | null {
    return this.yourId;
  }

  you(): number {
    return this.youAngle;
  }

  youAzimuth(): number {
    const a = this.youAngle;

    return Math.atan2(Math.cos(a), Math.sin(a));
  }

  teamIds(): ReadonlyArray<string> {
    return this.play?.teamIds ?? [];
  }

  cardCorners(out: Array<Vector3>): Array<Vector3> {
    out.length = 0;
    const n = Math.max(3, this.cards.filter((c) => c.face).length);
    const half = this.arcHalf(n);
    const az = this.youAzimuth();

    for (const k of [-1, 1]) {
      const phi = az + k * half;

      for (const r of [CARD_ARC - CARD_H / 2, CARD_ARC + CARD_H / 2]) {
        out.push(new Vector3(Math.sin(phi) * r, TABLE_TOP, Math.cos(phi) * r));
      }
    }

    out.push(
      new Vector3(
        Math.sin(az) * (CARD_ARC + CARD_H / 2),
        TABLE_TOP,
        Math.cos(az) * (CARD_ARC + CARD_H / 2),
      ),
    );

    return out;
  }

  calm(): number {
    return this.cardsLevel;
  }

  settle(): void {
    this.update(10, 0, null, true);
  }

  update(
    dt: number,
    time: number,
    camera: PerspectiveCamera | null,
    snap = false,
  ): void {
    const play = this.play;
    const standing = this.seating.standing();
    const you = standing.find((s) => s.isYou);

    if (you && you.angle !== this.youAngle) {
      this.youAngle = you.angle;

      if (this.cardKey) {
        this.layCards(this.play?.cards ?? [], false);
      }
    }

    this.yourId = you?.id ?? null;
    const team = new Set(play?.teamIds ?? []);
    const leader = play?.leaderId ?? null;
    const step = snap ? 1 : dt / GLOW_FADE;

    this.seating.ringLook = play
      ? (id) =>
          id === leader
            ? { level: 1, scale: 1.32 }
            : team.has(id)
              ? { level: 0.42, scale: 1 }
              : { level: 0.12, scale: 1 }
      : null;

    for (const s of standing) {
      let glow = this.glows.get(s.id);
      const want = team.has(s.id) ? 1 : 0;

      if (!glow) {
        if (!want) {
          s.figure.setGlow(this.teamColor, 0);
          continue;
        }

        const columnMaterial = this.columnMat.clone();
        const levelUniform: IUniform<number> = { value: 0 };

        columnMaterial.uniforms.uLevel = levelUniform;
        const column = new Mesh(this.columnGeo, columnMaterial);

        this.bin.add(columnMaterial);
        this.group.add(column);
        glow = { level: 0, column, levelUniform };
        this.glows.set(s.id, glow);
      }

      glow.level = toward(glow.level, want, step);
      const level = glow.level * s.arrive;

      s.figure.setGlow(this.teamColor, level * 0.3);
      glow.column.position.copy(s.at);
      glow.column.visible = level > 0.01;
      glow.levelUniform.value =
        level * (0.85 + 0.15 * Math.sin(time * 1.8 + s.angle * 3));
    }

    for (const [id, glow] of this.glows) {
      if (!standing.some((s) => s.id === id)) {
        glow.level = 0;
        glow.column.visible = false;
      }
    }

    const head = standing.find((s) => s.id === leader);

    if (head && head.id !== this.crownFor) {
      if (this.crownFor !== null && this.crownLevel > 0.5 && !snap) {
        this.crownFrom.copy(this.crownAt);
        this.crownFlight = 0;
      }

      this.crownFor = head.id;
    }

    this.crownLevel = toward(this.crownLevel, head ? 1 : 0, step);
    this.crownFlight = snap
      ? 1
      : toward(this.crownFlight, 1, dt / CROWN_FLIGHT);
    const flying = this.crownFlight < 1;

    if (head) {
      if (flying) {
        this.crownAt.lerpVectors(
          this.crownFrom,
          head.at,
          easeInOut(this.crownFlight),
        );
      } else {
        this.crownAt.copy(head.at);
      }
    }

    this.crown.visible = this.crownLevel > 0.01;

    if (this.crown.visible) {
      const lift = head ? head.arrive : 1;
      const arc = flying ? Math.sin(this.crownFlight * Math.PI) * CROWN_ARC : 0;

      this.crown.position.set(
        this.crownAt.x,
        (HEAD - 0.6) * lift + arc + Math.sin(time * 1.4) * 0.06,
        this.crownAt.z,
      );
      this.crown.rotation.y = time * 0.5;
      this.crown.scale.setScalar(Math.max(0.001, this.crownLevel));
    }

    this.updateLines(standing, team, step, time);

    if (camera?.view) {
      this.lineMat.resolution.set(camera.view.width, camera.view.height);
    }

    this.updateCards(dt, snap);
    this.updateMark(standing, dt, snap);
    this.updateWaiting(dt, time, snap);
    this.updatePools(standing, dt, snap);
  }

  private updatePools(
    standing: ReadonlyArray<Standing>,
    dt: number,
    snap: boolean,
  ): void {
    const evil = this.play?.evil ?? null;

    if (evil && evil.ids.length > 0) {
      this.poolIds = evil.ids;
      this.poolPeak = EVIL_POOL_OPACITY[evil.winner];
    }

    const want = evil && evil.ids.length > 0 ? 1 : 0;

    this.poolLevel = toward(
      this.poolLevel,
      want,
      snap ? 1 : dt / (want ? POOL_GROW : POOL_FADE),
    );

    if (this.poolLevel <= 0.01 && this.pools.size === 0) {
      return;
    }

    const mat = this.poolMaterial();
    const shown = new Set(this.poolLevel > 0.01 ? this.poolIds : []);

    mat.opacity = easeOut(this.poolLevel) * this.poolPeak;

    for (const [id, pool] of this.pools) {
      if (!shown.has(id)) {
        pool.visible = false;
      }
    }

    for (const id of shown) {
      const seat = standing.find((s) => s.id === id);
      let pool = this.pools.get(id);

      if (!seat) {
        if (pool) {
          pool.visible = false;
        }

        continue;
      }

      if (!pool) {
        pool = new Mesh(this.poolGeometry(), mat);
        pool.rotation.x = -Math.PI / 2;
        pool.name = "evil-pool";
        this.pools.set(id, pool);
        this.group.add(pool);
      }

      pool.visible = true;
      pool.position.set(seat.at.x, seat.at.y + POOL_LIFT, seat.at.z);
      pool.scale.setScalar(want ? 0.85 + 0.15 * easeOut(this.poolLevel) : 1);
    }
  }

  private poolGeometry(): CircleGeometry {
    this.poolGeo ??= this.bin.add(new CircleGeometry(POOL_RADIUS, 48));

    return this.poolGeo;
  }

  private poolMaterial(): MeshBasicMaterial {
    this.poolTexture ??= glowTexture(this.bin, 1.3);
    this.poolMat ??= this.bin.add(
      new MeshBasicMaterial({
        map: this.poolTexture,
        color: this.p.evil,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        opacity: 0,
      }),
    );

    return this.poolMat;
  }

  private updateMark(
    standing: ReadonlyArray<Standing>,
    dt: number,
    snap: boolean,
  ): void {
    const mark = this.play?.mark ?? null;
    const seat = mark ? standing.find((s) => s.id === mark.id) : undefined;

    if (seat && seat.id !== this.markFor) {
      if (this.markFor !== null && this.markLevel > 0.5 && !snap) {
        this.markFrom.copy(this.markAt);
        this.markMove = 0;
      } else {
        this.markMove = 1;
      }

      this.markFor = seat.id;
    }

    const solid = mark?.solid ?? false;

    const calm = mark?.tone === "neutral" ? 1 : 0;

    this.markCalm = snap ? calm : toward(this.markCalm, calm, dt / MARK_CALM);

    if (mark) {
      this.markMat.color.lerpColors(
        mark.tone === "lady" ? this.p.lady : this.p.mark,
        this.p.steel,
        easeInOut(this.markCalm),
      );
    }

    if (solid && this.markSolid.visible === false) {
      this.markStrike = snap || this.play?.skipped ? 1 : 0;
    }

    this.markSolid.visible = solid;
    this.markDashes.visible = !solid;
    this.markLevel = toward(this.markLevel, seat ? 1 : 0, snap ? 1 : dt / 0.2);
    this.markMove = snap ? 1 : toward(this.markMove, 1, dt / MARK_MOVE);
    this.markStrike = snap ? 1 : toward(this.markStrike, 1, dt / MARK_STRIKE);

    if (seat) {
      if (this.markMove < 1) {
        this.markAt.lerpVectors(
          this.markFrom,
          seat.at,
          easeInOut(this.markMove),
        );
      } else {
        this.markAt.copy(seat.at);
      }
    }

    this.mark.visible = this.markLevel > 0.01;
    this.mark.position.set(this.markAt.x, this.markAt.y + 0.03, this.markAt.z);
    this.mark.scale.setScalar(
      solid ? 1 + 0.35 * (1 - easeOutBack(this.markStrike)) : 1,
    );
    this.markMat.opacity = this.markLevel * (solid ? 1 : 0.9);
  }

  strike(): StrikeLook | null {
    const mark = this.play?.mark;

    if (!mark?.solid || mark.tone === "lady" || !this.mark.visible) {
      return null;
    }

    return this.markCalm <= 0
      ? "fail"
      : this.markCalm >= 1
        ? "neutral"
        : "fading";
  }

  private updateWaiting(dt: number, time: number, snap: boolean): void {
    const want = this.play?.waiting ? 1 : 0;

    this.waitLevel = toward(this.waitLevel, want, snap ? 1 : dt / 0.6);
    this.waitRing.visible = this.waitLevel > 0.01;
    const breath = snap
      ? 1
      : 0.75 + 0.25 * Math.sin((time * Math.PI * 2) / WAIT_BREATH);

    this.waitMat.opacity = this.waitLevel * 0.55 * breath;
    this.waitRing.scale.setScalar(snap ? 1 : 0.97 + 0.03 * breath);
  }

  private updateLines(
    standing: Array<Standing>,
    team: Set<string>,
    step: number,
    time: number,
  ): void {
    const members = standing.filter((s) => team.has(s.id));
    const chain = orderChain(members);
    const key = chain.map((s) => s.id).join(",");

    if (key !== this.lineKey) {
      this.lineKey = key;
      this.lineIds = chain.map((s) => s.id);
      this.lineGeo?.dispose();
      this.lineGeo = null;

      if (chain.length >= 2) {
        const positions: Array<number> = [];
        const colors: Array<number> = [];
        const ends = chain.map((s) =>
          s.at
            .clone()
            .multiplyScalar((STAND - 0.75) / STAND)
            .setY(LINE_Y),
        );

        for (let i = 1; i < ends.length; i++) {
          const a = nth(ends, i - 1);
          const b = nth(ends, i);
          const bow = a.distanceTo(b) * 0.12;
          const segs = 16;

          for (let k = i === 1 ? 0 : 1; k <= segs; k++) {
            const t = k / segs;

            positions.push(
              a.x + (b.x - a.x) * t,
              a.y + (b.y - a.y) * t + Math.sin(Math.PI * t) * bow,
              a.z + (b.z - a.z) * t,
            );
            colors.push(this.teamColor.r, this.teamColor.g, this.teamColor.b);
          }
        }

        this.lineGeo = new LineGeometry();
        this.lineGeo.setPositions(positions);
        this.lineGeo.setColors(colors);
        this.line.geometry = this.lineGeo;
      }

      chain.forEach((s, i) => {
        const node = this.nodes[i];

        if (!node) {
          return;
        }

        node.position
          .copy(s.at)
          .multiplyScalar((STAND - 0.75) / STAND)
          .setY(LINE_Y);
      });
    }

    const levels = this.lineIds.map((id) => this.glows.get(id)?.level ?? 0);
    const want = levels.length >= 2 ? Math.min(...levels) : 0;

    this.lineLevel = toward(this.lineLevel, want, step);
    this.line.visible = !!this.lineGeo && this.lineLevel > 0.01;
    this.lineMat.opacity = this.lineLevel * 0.9;
    this.nodes.forEach((node, i) => {
      const id = this.lineIds[i];
      const level = id ? (this.glows.get(id)?.level ?? 0) : 0;

      node.visible = level > 0.01;
      node.material.opacity =
        level * (0.75 + 0.25 * Math.sin(time * 2.2 + i * 1.3));
    });
  }

  private layCards(cards: ReadonlyArray<QuestCard>, fresh: boolean): void {
    while (this.cards.length < cards.length) {
      this.cards.push(this.makeCard());
    }

    const half = this.arcHalf(cards.length);
    const az = this.youAzimuth();

    this.cards.forEach((card, i) => {
      const face = cards[i] ?? null;

      card.face = face;

      if (!face) {
        return;
      }

      card.front.material = this.faceMat(face);
      const t = cards.length > 1 ? i / (cards.length - 1) : 0.5;
      const phi = az - half + t * half * 2;

      card.group.position.set(
        Math.sin(phi) * CARD_ARC,
        TABLE_TOP,
        Math.cos(phi) * CARD_ARC,
      );
      card.group.rotation.y = phi;

      if (fresh) {
        card.land = 0;
        card.flip = 0;
        card.delay = i * CARD_STAGGER;
      }
    });
  }

  private arcHalf(n: number): number {
    return ((n - 1) * CARD_STEP) / 2;
  }

  private updateCards(dt: number, snap: boolean): void {
    const shown = this.play?.cardsShown ?? 0;
    const settled =
      snap ||
      (this.play?.skipped ?? false) ||
      (this.play?.cardsSettled ?? false);
    let any = false;

    this.cards.forEach((card, i) => {
      const want = card.face ? 1 : 0;

      if (settled) {
        card.delay = 0;
        card.land = want;
        card.flip = want && i < shown ? 1 : 0;
      } else if (card.delay > 0 && want) {
        card.delay = Math.max(0, card.delay - dt);
      } else {
        card.land = toward(card.land, want, dt / CARD_LAND);
        const up = want && i < shown && card.land >= 1 ? 1 : 0;

        card.flip = toward(card.flip, up, dt / CARD_FLIP);
      }

      card.group.visible = card.land > 0.001;

      if (!card.group.visible) {
        return;
      }

      any = true;
      const l = card.land;
      const fall = 1 - easeOutBack(l);

      card.group.position.y = TABLE_TOP + 0.02 + fall * 2.4;
      card.flipper.rotation.z = Math.PI * (1 - easeInOut(card.flip));
      card.flipper.position.y = Math.sin(Math.PI * card.flip) * 0.55;
      card.group.scale.setScalar(Math.max(0.001, Math.min(1, l * 1.6)));
    });
    this.cardsLevel = toward(
      this.cardsLevel,
      any && this.cardKey ? 1 : 0,
      snap ? 1 : dt / 0.6,
    );
  }

  private makeCard(): Card {
    const group = new Group();
    const flipper = new Group();

    flipper.name = "quest-card";
    group.add(flipper);
    const front = new Mesh(this.cardGeo, this.faceMat("success"));

    front.rotation.x = -Math.PI / 2;
    front.position.y = 0.012;
    flipper.add(front);
    const back = new Mesh(this.cardGeo, this.backMaterial());

    back.rotation.x = Math.PI / 2;
    back.position.y = -0.012;
    flipper.add(back);
    group.visible = false;
    this.group.add(group);

    return { group, flipper, front, face: null, land: 0, flip: 0, delay: 0 };
  }

  private backMaterial(): MeshBasicMaterial {
    if (!this.backMat) {
      this.backMat = this.bin.add(
        new MeshBasicMaterial({ map: this.texture("back") }),
      );
    }

    return this.backMat;
  }

  private faceMat(face: QuestCard): MeshBasicMaterial {
    let mat = this.faceMats[face];

    if (!mat) {
      mat = this.bin.add(
        new MeshBasicMaterial({
          map: this.texture(face),
          color: new Color().setScalar(0.72),
        }),
      );
      this.faceMats[face] = mat;
    }

    return mat;
  }

  private texture(kind: QuestCard | "back"): CanvasTexture {
    let texture = this.textures[kind];

    if (!texture) {
      texture = this.bin.add(
        new CanvasTexture(drawCard(kind, this.p, this.font)),
      );
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 4;
      this.textures[kind] = texture;
    }

    return texture;
  }

  pick(
    x: number,
    y: number,
    camera: PerspectiveCamera,
    layout: Layout,
  ): string | null {
    const ray = new Ray();

    ray.origin.setFromMatrixPosition(camera.matrixWorld);
    ray.direction.set(x, y, 0.5).unproject(camera).sub(ray.origin).normalize();
    const tanHalf = Math.tan(((camera.fov / 2) * Math.PI) / 180) / camera.zoom;
    const cap = STAND * Math.sin(Math.PI / 10);
    let best: string | null = null;
    let bestT = Infinity;
    const toAxis = new Vector3();
    const forward = new Vector3();

    camera.getWorldDirection(forward);

    for (const s of this.seating.standing()) {
      if (s.arrive < 0.5) {
        continue;
      }

      const depth = toAxis
        .copy(s.at)
        .setY(HIT_TOP / 2)
        .sub(ray.origin)
        .dot(forward);

      if (depth <= 0) {
        continue;
      }

      const perPx = (2 * depth * tanHalf) / Math.max(1, layout.height);
      const radius = Math.min(cap, Math.max(1.0, (HIT_MIN_PX / 2) * perPx));
      const t = hitCylinder(ray, s.at, radius, HIT_TOP);

      if (t !== null && t < bestT) {
        bestT = t;
        best = s.id;
      }
    }

    return best;
  }

  dispose(): void {
    this.lineGeo?.dispose();
    this.line.geometry.dispose();
  }
}

function orderChain(members: Array<Standing>): Array<Standing> {
  if (members.length < 3) {
    return members;
  }

  const sorted = [...members].sort((a, b) => a.angle - b.angle);
  let widest = 0;
  let at = 0;

  for (let i = 0; i < sorted.length; i++) {
    const a = nth(sorted, i).angle;
    const b = nth(sorted, (i + 1) % sorted.length).angle;
    const gap = (b - a + Math.PI * 4) % (Math.PI * 2);

    if (gap > widest) {
      widest = gap;
      at = (i + 1) % sorted.length;
    }
  }

  return [...sorted.slice(at), ...sorted.slice(0, at)];
}

function toward(value: number, target: number, step: number): number {
  return value < target
    ? Math.min(target, value + step)
    : Math.max(target, value - step);
}

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function easeOutBack(t: number): number {
  const c = 1.4;

  return t >= 1 ? 1 : 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
}
