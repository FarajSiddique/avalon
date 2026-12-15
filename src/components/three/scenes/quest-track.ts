import {
  AdditiveBlending,
  CanvasTexture,
  CircleGeometry,
  type Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  RingGeometry,
  SRGBColorSpace,
} from "three";
import { QUEST_COUNT } from "@/shared/constants";
import { at as nth } from "../guards";
import { type Bin, glowTexture } from "../kit";
import type { Palette } from "../palette";
import type { TrackMoon, TrackPlay } from "../types";
import { drawMoon } from "./quest-track-art";
import {
  type MoonFace,
  type MoonTone,
  MOON_SIZE,
  moonFace,
  moonKey,
  moonSpot,
  STONE_COUNT,
  STONE_SIZE,
  staggered,
  stoneLooks,
  stoneSpot,
  TRACK_TOP,
  trackSignature,
} from "./quest-track-layout";

const RISE = 1.1;
const SINK = 0.7;
const RISE_SPREAD = 0.4;
const RISE_DEPTH = 0.3;
const CHANGE = 0.6;
const FILL = 0.32;

const TONE_LEVEL: Record<MoonTone, number> = {
  dim: 0.5,
  lit: 0.72,
  success: 0.85,
  fail: 0.85,
  dark: 0.6,
};

const HALO_LEVEL: Record<MoonTone, number> = {
  dim: 0,
  lit: 0.32,
  success: 0.3,
  fail: 0.3,
  dark: 0,
};

interface Moon {
  pivot: Group;
  face: Mesh<CircleGeometry, MeshBasicMaterial>;
  outer: Mesh<RingGeometry, MeshBasicMaterial>;
  inner: Mesh<RingGeometry, MeshBasicMaterial>;
  halo: Mesh<PlaneGeometry, MeshBasicMaterial>;
  shown: TrackMoon | null;
  look: MoonFace | null;
  change: number;
}

interface Stone {
  pivot: Group;
  ember: Mesh;
  warn: Mesh<RingGeometry, MeshBasicMaterial>;
  fill: number;
  warning: number;
}

export class QuestTrackView {
  private group = new Group();
  private track: TrackPlay | null = null;
  private signature = "";
  private moons: Array<Moon> = [];
  private stones: Array<Stone> = [];
  private rise = 0;
  private placedAz = Number.NaN;
  private textures = new Map<string, CanvasTexture>();
  private rimMat: MeshBasicMaterial;
  private rimDarkMat: MeshBasicMaterial;

  constructor(
    private p: Palette,
    private bin: Bin,
    parent: Object3D,
    metal: Color,
    inlay: number,
    private lite = false,
    private font = "serif",
  ) {
    parent.add(this.group);
    this.group.name = "quest-track";
    const rim = metal.clone().multiplyScalar(rimLevel(inlay));

    this.rimMat = bin.add(new MeshBasicMaterial({ color: rim }));
    this.rimDarkMat = bin.add(
      new MeshBasicMaterial({ color: rim.clone().multiplyScalar(0.55) }),
    );
    const halo = glowTexture(bin, 1.8);
    const faceGeo = bin.add(new CircleGeometry(MOON_SIZE * 0.9, 40));
    const outerGeo = bin.add(new RingGeometry(MOON_SIZE * 0.88, MOON_SIZE, 48));
    const innerGeo = bin.add(
      new RingGeometry(MOON_SIZE * 0.72, MOON_SIZE * 0.79, 48),
    );
    const haloGeo = bin.add(new PlaneGeometry(MOON_SIZE * 4, MOON_SIZE * 4));

    for (let i = 0; i < QUEST_COUNT; i++) {
      const pivot = new Group();

      pivot.name = "quest-moon";
      pivot.visible = false;
      const face = new Mesh(faceGeo, bin.add(new MeshBasicMaterial()));
      const outer = new Mesh(outerGeo, this.rimMat);
      const inner = new Mesh(innerGeo, this.rimMat);
      const halos = new Mesh(
        haloGeo,
        bin.add(
          new MeshBasicMaterial({
            map: halo,
            transparent: true,
            depthWrite: false,
            blending: AdditiveBlending,
            opacity: 0,
          }),
        ),
      );

      for (const [mesh, y] of [
        [halos, -0.004],
        [face, 0],
        [outer, 0.006],
        [inner, 0.006],
      ] as const) {
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = y;
        pivot.add(mesh);
      }

      this.group.add(pivot);
      this.moons.push({
        pivot,
        face,
        outer,
        inner,
        halo: halos,
        shown: null,
        look: null,
        change: 1,
      });
    }

    const holeGeo = bin.add(new CircleGeometry(STONE_SIZE * 0.66, 24));
    const ringGeo = bin.add(
      new RingGeometry(STONE_SIZE * 0.66, STONE_SIZE, 28),
    );
    const emberGeo = bin.add(new CircleGeometry(STONE_SIZE * 0.5, 4));
    const warnGeo = bin.add(
      new RingGeometry(STONE_SIZE * 1.18, STONE_SIZE * 1.42, 32),
    );
    const holeMat = bin.add(new MeshBasicMaterial({ color: p["sky-top"] }));
    const ringMat = bin.add(
      new MeshBasicMaterial({ color: p.stone.clone().multiplyScalar(0.9) }),
    );
    const emberMat = bin.add(
      new MeshBasicMaterial({
        color: p["fire-outer"].clone().multiplyScalar(0.95),
      }),
    );

    for (let i = 0; i < STONE_COUNT; i++) {
      const pivot = new Group();

      pivot.name = "rejection-stone";
      pivot.visible = false;
      const hole = new Mesh(holeGeo, holeMat);
      const ring = new Mesh(ringGeo, ringMat);
      const ember = new Mesh(emberGeo, emberMat);
      const warn = new Mesh(
        warnGeo,
        bin.add(
          new MeshBasicMaterial({
            color: p.fail,
            transparent: true,
            depthWrite: false,
            blending: AdditiveBlending,
            opacity: 0,
          }),
        ),
      );

      for (const [mesh, y] of [
        [hole, 0],
        [ring, 0.001],
        [ember, 0.003],
        [warn, 0.001],
      ] as const) {
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = y;
        pivot.add(mesh);
      }

      ember.visible = false;
      warn.visible = false;
      this.group.add(pivot);
      this.stones.push({ pivot, ember, warn, fill: 0, warning: 0 });
    }
  }

  set(track: TrackPlay | null): void {
    const signature = trackSignature(track);

    if (signature === this.signature) {
      return;
    }

    this.signature = signature;
    this.track = track;
  }

  shown(index: number): TrackMoon | null {
    return this.moons[index]?.shown ?? null;
  }

  settle(youAz: number, held: number | null = null): void {
    this.update(10, youAz, held, true);
  }

  update(dt: number, youAz: number, held: number | null, snap = false): void {
    const cut = snap || this.lite;
    const track = this.track;

    this.rise = cut
      ? track
        ? 1
        : 0
      : track
        ? Math.min(1, this.rise + dt / RISE)
        : Math.max(0, this.rise - dt / SINK);

    if (!track && this.rise <= 0) {
      for (const moon of this.moons) {
        moon.shown = null;
        moon.look = null;
        moon.change = 1;
      }

      for (const stone of this.stones) {
        stone.fill = 0;
        stone.warning = 0;
      }
    }

    if (youAz !== this.placedAz) {
      this.placedAz = youAz;
      this.place(youAz);
    }

    this.updateMoons(dt, youAz, held, cut);
    this.updateStones(dt, cut);
  }

  private place(youAz: number): void {
    this.moons.forEach((moon, i) => {
      const at = moonSpot(youAz, i);

      moon.pivot.position.set(at.x, TRACK_TOP, at.z);
    });
    this.stones.forEach((stone, i) => {
      const at = stoneSpot(youAz, i);

      stone.pivot.position.set(at.x, TRACK_TOP, at.z);
      stone.pivot.rotation.y = youAz;
    });
  }

  private updateMoons(
    dt: number,
    youAz: number,
    held: number | null,
    cut: boolean,
  ): void {
    const wanted = this.track?.moons ?? [];

    this.moons.forEach((moon, i) => {
      const want = wanted[i] ?? null;

      if (want && i !== held) {
        if (!moon.shown) {
          moon.shown = want;
          moon.change = 1;
        } else if (moonKey(moon.shown) !== moonKey(want)) {
          moon.shown = want;
          moon.change = cut ? 1 : 0;
        }
      }

      moon.change = cut ? 1 : Math.min(1, moon.change + dt / CHANGE);

      if (moon.shown) {
        this.dress(moon, moonFace(moon.shown));
      }

      const level = moon.shown
        ? staggered(this.rise, i, QUEST_COUNT, RISE_SPREAD)
        : 0;

      moon.pivot.visible = level > 0.001;

      if (!moon.pivot.visible || !moon.look) {
        return;
      }

      const look = moon.look;
      const up = easeOut(level);
      const c = look.tone === "dark" ? 1 : moon.change;
      const flash = 1 - c;
      const pop =
        look.tone === "fail"
          ? 1 - 0.1 * Math.sin(Math.PI * c)
          : 1 + 0.28 * Math.sin(Math.PI * c);
      const shake =
        look.tone === "fail" ? Math.sin(c * Math.PI * 7) * 0.14 * flash : 0;

      moon.pivot.position.y = TRACK_TOP - (1 - up) * RISE_DEPTH;
      moon.pivot.rotation.y = youAz + shake;
      moon.pivot.scale.setScalar(Math.max(0.001, up * pop));
      moon.face.material.color.setScalar(
        TONE_LEVEL[look.tone] + 0.45 * flash * flash,
      );
      moon.halo.material.opacity = (HALO_LEVEL[look.tone] + 0.7 * flash) * up;
      moon.halo.visible = moon.halo.material.opacity > 0.001;
    });
  }

  private dress(moon: Moon, look: MoonFace): void {
    if (moon.look?.key === look.key && moon.look.rims === look.rims) {
      return;
    }

    moon.look = look;
    moon.face.material.map = this.texture(look);
    moon.face.material.needsUpdate = true;
    const rim = look.tone === "dark" ? this.rimDarkMat : this.rimMat;

    moon.outer.material = rim;
    moon.inner.material = rim;
    moon.inner.visible = look.rims === 2;
    moon.halo.material.color.copy(this.haloColor(look.tone));
  }

  private haloColor(tone: MoonTone): Color {
    switch (tone) {
      case "success":
        return this.p.gold;
      case "fail":
        return this.p.fail;
      default:
        return this.p["fire-glow"];
    }
  }

  private updateStones(dt: number, cut: boolean): void {
    const looks = this.track ? stoneLooks(this.track.rejections) : null;
    const step = cut ? 1 : dt / FILL;

    this.stones.forEach((stone, i) => {
      const look = looks ? nth(looks, i) : null;

      if (look) {
        stone.fill = toward(stone.fill, look === "ember" ? 1 : 0, step);
        stone.warning = toward(stone.warning, look === "warning" ? 1 : 0, step);
      }

      const level = staggered(this.rise, i, STONE_COUNT, RISE_SPREAD);

      stone.pivot.visible = level > 0.001;

      if (!stone.pivot.visible) {
        return;
      }

      const up = easeOut(level);

      stone.pivot.position.y = TRACK_TOP - (1 - up) * RISE_DEPTH;
      stone.pivot.scale.setScalar(Math.max(0.001, up));
      stone.ember.visible = stone.fill > 0.001;
      stone.ember.scale.setScalar(Math.max(0.001, easeOutBack(stone.fill)));
      stone.warn.visible = stone.warning > 0.001;
      stone.warn.material.opacity = 0.85 * stone.warning;
    });
  }

  private texture(look: MoonFace): CanvasTexture {
    let texture = this.textures.get(look.key);

    if (!texture) {
      texture = this.bin.add(
        new CanvasTexture(drawMoon(look, this.p, this.font)),
      );
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 4;
      this.textures.set(look.key, texture);
    }

    return texture;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.textures.clear();
  }
}

function rimLevel(inlay: number): number {
  return Math.min(1.1, Math.max(0.45, 0.4 + 0.4 * inlay));
}

function toward(value: number, target: number, step: number): number {
  return value < target
    ? Math.min(target, value + step)
    : Math.max(target, value - step);
}

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

function easeOutBack(t: number): number {
  const c = 1.6;

  return t >= 1 ? 1 : 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
}
