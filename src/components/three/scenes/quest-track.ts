import {
  AdditiveBlending,
  BufferAttribute,
  type BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  SRGBColorSpace,
  type Texture,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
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
  type StoneLook,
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
const SHOWN = 0.001;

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
  shown: TrackMoon | null;
  look: MoonFace | null;
  dressed: TrackMoon | null;
  change: number;
}

interface Stone {
  fill: number;
  warning: number;
}

const HIDDEN = new Matrix4().makeScale(0, 0, 0);

export class QuestTrackView {
  private group = new Group();
  private track: TrackPlay | null = null;
  private signature = "";
  private moons: Array<Moon> = [];
  private stones: Array<Stone> = [];
  private halos: InstancedMesh;
  private stoneBeds: InstancedMesh;
  private embers: InstancedMesh;
  private warnings: InstancedMesh;
  private rise = 0;
  private placedAz = Number.NaN;
  private textures = new Map<string, CanvasTexture>();
  private rim: Color;
  private matrix = new Matrix4();
  private spin = new Quaternion();
  private looksFor: number | null = null;
  private looks: ReadonlyArray<StoneLook> | null = null;
  private at = new Vector3();
  private size = new Vector3();
  private glow = new Color();
  private up = new Vector3(0, 1, 0);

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
    this.rim = metal.clone().multiplyScalar(rimLevel(inlay));
    const faceGeo = bin.add(new CircleGeometry(MOON_SIZE, 48));

    for (let i = 0; i < QUEST_COUNT; i++) {
      const pivot = new Group();

      pivot.name = "quest-moon";
      pivot.visible = false;
      const face = new Mesh(faceGeo, bin.add(new MeshBasicMaterial()));

      face.rotation.x = -Math.PI / 2;
      pivot.add(face);
      this.group.add(pivot);
      this.moons.push({
        pivot,
        face,
        shown: null,
        look: null,
        dressed: null,
        change: 1,
      });
    }

    this.halos = this.instanced(
      "quest-moon-halos",
      flat(new PlaneGeometry(MOON_SIZE * 4, MOON_SIZE * 4), -0.004),
      glowMaterial(glowTexture(bin, 1.8)),
      QUEST_COUNT,
      true,
    );
    this.stoneBeds = this.instanced(
      "rejection-stones",
      stoneBed(p),
      new MeshBasicMaterial({ vertexColors: true }),
      STONE_COUNT,
    );
    this.embers = this.instanced(
      "rejection-embers",
      flat(new CircleGeometry(STONE_SIZE * 0.5, 4), 0.003),
      new MeshBasicMaterial({
        color: p["fire-outer"].clone().multiplyScalar(0.95),
      }),
      STONE_COUNT,
    );
    this.warnings = this.instanced(
      "rejection-warnings",
      flat(new RingGeometry(STONE_SIZE * 1.18, STONE_SIZE * 1.42, 32), 0.001),
      new MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        color: p.fail,
      }),
      STONE_COUNT,
      true,
    );

    for (let i = 0; i < STONE_COUNT; i++) {
      this.stones.push({ fill: 0, warning: 0 });
    }
  }

  private instanced(
    name: string,
    geometry: BufferGeometry,
    material: MeshBasicMaterial,
    count: number,
    tinted = false,
  ): InstancedMesh {
    const mesh = new InstancedMesh(
      this.bin.add(geometry),
      this.bin.add(material),
      count,
    );

    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.visible = false;

    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, HIDDEN);

      if (tinted) {
        mesh.setColorAt(i, this.glow.setScalar(0));
      }
    }

    this.group.add(mesh);

    return mesh;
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
        moon.dressed = null;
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
    this.updateStones(dt, youAz, cut);
  }

  private place(youAz: number): void {
    this.moons.forEach((moon, i) => {
      const at = moonSpot(youAz, i);

      moon.pivot.position.set(at.x, TRACK_TOP, at.z);
    });
  }

  private updateMoons(
    dt: number,
    youAz: number,
    held: number | null,
    cut: boolean,
  ): void {
    const wanted = this.track?.moons ?? [];
    let glowing = false;

    this.moons.forEach((moon, i) => {
      const want = wanted[i] ?? null;

      if (want && (held === null || (i !== held && i !== held + 1))) {
        if (!moon.shown) {
          moon.shown = want;
          moon.change = 1;
        } else if (moonKey(moon.shown) !== moonKey(want)) {
          moon.shown = want;
          moon.change = cut ? 1 : 0;
        }
      }

      moon.change = cut ? 1 : Math.min(1, moon.change + dt / CHANGE);

      if (moon.shown && moon.shown !== moon.dressed) {
        moon.dressed = moon.shown;
        this.dress(moon, moonFace(moon.shown));
      }

      const level = moon.shown
        ? staggered(this.rise, i, QUEST_COUNT, RISE_SPREAD)
        : 0;

      moon.pivot.visible = level > SHOWN;

      if (!moon.pivot.visible || !moon.look) {
        this.halos.setMatrixAt(i, HIDDEN);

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
      const tone = TONE_LEVEL[look.tone];
      const halo = (HALO_LEVEL[look.tone] + 0.7 * flash) * up;

      moon.pivot.position.y = TRACK_TOP - (1 - up) * RISE_DEPTH;
      moon.pivot.rotation.y = youAz + shake;
      moon.pivot.scale.setScalar(Math.max(SHOWN, up * pop));
      moon.face.material.color.setScalar((tone + 0.45 * flash * flash) / tone);

      if (halo > SHOWN) {
        glowing = true;
        moon.pivot.updateMatrix();
        this.halos.setMatrixAt(i, moon.pivot.matrix);
        this.halos.setColorAt(
          i,
          this.glow.copy(this.haloColor(look.tone)).multiplyScalar(halo),
        );
      } else {
        this.halos.setMatrixAt(i, HIDDEN);
      }
    });

    this.halos.visible = glowing;
    touch(this.halos);
  }

  private dress(moon: Moon, look: MoonFace): void {
    if (moon.look?.key === look.key && moon.look.rims === look.rims) {
      return;
    }

    moon.look = look;
    moon.face.material.map = this.texture(look);
    moon.face.material.needsUpdate = true;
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

  private updateStones(dt: number, youAz: number, cut: boolean): void {
    const count = this.track?.rejections ?? null;

    if (count !== this.looksFor) {
      this.looksFor = count;
      this.looks = count === null ? null : stoneLooks(count);
    }

    const looks = this.looks;
    const step = cut ? 1 : dt / FILL;
    let standing = false;
    let burning = false;
    let warning = false;

    this.spin.setFromAxisAngle(this.up, youAz);
    this.stones.forEach((stone, i) => {
      const look = looks ? nth(looks, i) : null;

      if (look) {
        stone.fill = toward(stone.fill, look === "ember" ? 1 : 0, step);
        stone.warning = toward(stone.warning, look === "warning" ? 1 : 0, step);
      }

      const level = staggered(this.rise, i, STONE_COUNT, RISE_SPREAD);

      if (level <= SHOWN) {
        this.stoneBeds.setMatrixAt(i, HIDDEN);
        this.embers.setMatrixAt(i, HIDDEN);
        this.warnings.setMatrixAt(i, HIDDEN);

        return;
      }

      const up = easeOut(level);
      const spot = stoneSpot(youAz, i);
      const y = TRACK_TOP - (1 - up) * RISE_DEPTH;

      standing = true;
      this.at.set(spot.x, y, spot.z);
      this.stoneBeds.setMatrixAt(i, this.placed(Math.max(SHOWN, up)));

      if (stone.fill > SHOWN) {
        burning = true;
        this.embers.setMatrixAt(
          i,
          this.placed(Math.max(SHOWN, up * easeOutBack(stone.fill))),
        );
      } else {
        this.embers.setMatrixAt(i, HIDDEN);
      }

      if (stone.warning > SHOWN) {
        warning = true;
        this.warnings.setMatrixAt(i, this.placed(Math.max(SHOWN, up)));
        this.warnings.setColorAt(
          i,
          this.glow.copy(this.p.fail).multiplyScalar(0.85 * stone.warning),
        );
      } else {
        this.warnings.setMatrixAt(i, HIDDEN);
      }
    });

    this.stoneBeds.visible = standing;
    this.embers.visible = burning;
    this.warnings.visible = warning;
    touch(this.stoneBeds);
    touch(this.embers);
    touch(this.warnings);
  }

  private placed(scale: number): Matrix4 {
    return this.matrix.compose(this.at, this.spin, this.size.setScalar(scale));
  }

  private texture(look: MoonFace): CanvasTexture {
    const key = `${look.key}.${look.rims}`;
    let texture = this.textures.get(key);

    if (!texture) {
      const rim =
        look.tone === "dark" ? this.rim.clone().multiplyScalar(0.55) : this.rim;

      texture = this.bin.add(
        new CanvasTexture(
          drawMoon(look, this.p, this.font, {
            level: TONE_LEVEL[look.tone],
            rim,
          }),
        ),
      );
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 4;
      this.textures.set(key, texture);
    }

    return texture;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.halos.dispose();
    this.stoneBeds.dispose();
    this.embers.dispose();
    this.warnings.dispose();
    this.textures.clear();
  }
}

function flat<T extends BufferGeometry>(geometry: T, lift: number): T {
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, lift, 0);

  return geometry;
}

function glowMaterial(map: Texture): MeshBasicMaterial {
  return new MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

function painted(geometry: BufferGeometry, color: Color): BufferGeometry {
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    color.toArray(colors, i * 3);
  }

  return geometry.setAttribute("color", new BufferAttribute(colors, 3));
}

function stoneBed(p: Palette): BufferGeometry {
  const parts = [
    painted(new CircleGeometry(STONE_SIZE * 0.66, 24), p["sky-top"]),
    painted(
      new RingGeometry(STONE_SIZE * 0.66, STONE_SIZE, 28),
      p.stone.clone().multiplyScalar(0.9),
    ),
  ];
  const merged = mergeGeometries(parts);

  for (const part of parts) {
    part.dispose();
  }

  if (!merged) {
    throw new Error("The rejection stone parts do not merge");
  }

  return flat(merged, 0);
}

function touch(mesh: InstancedMesh): void {
  mesh.instanceMatrix.needsUpdate = true;

  if (mesh.instanceColor) {
    mesh.instanceColor.needsUpdate = true;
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
