import {
  CanvasTexture,
  type Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type Texture,
} from "three";
import { CLOAK_TOKENS, SKIN_TOKENS } from "@/client/avatar";
import type { Avatar, Emblem } from "@/shared/avatar";
import { sparklePath } from "@/components/art/seeded";
import { context2d, fillPath, isColorMaterial, isMesh } from "./guards";
import { costume, NECKLINE } from "./costume";
import { Bin } from "./kit";
import { isArtToken, type ArtToken, type Palette } from "./palette";
import { standard } from "./props";

export class EmblemTextures {
  private cache = new Map<Emblem, Texture>();
  constructor(private bin: Bin) {}
  get(emblem: Emblem): Texture {
    let texture = this.cache.get(emblem);

    if (!texture) {
      texture = this.bin.add(new CanvasTexture(drawEmblem(emblem)));
      texture.colorSpace = SRGBColorSpace;
      this.cache.set(emblem, texture);
    }

    return texture;
  }
}

function drawEmblem(emblem: Emblem): HTMLCanvasElement {
  const size = 96;
  const canvas = document.createElement("canvas");

  canvas.width = canvas.height = size;
  const ctx = context2d(canvas);

  ctx.translate(size / 2, size / 2);
  ctx.fillStyle = ctx.strokeStyle = "white";
  ctx.lineWidth = 7;
  ctx.lineCap = ctx.lineJoin = "round";

  switch (emblem) {
    case "star":
      fillPath(ctx, new Path2D(sparklePath(40)));
      break;
    case "moon":
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "destination-out";
      ctx.beginPath();
      ctx.arc(16, -10, 30, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "sun":
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;

        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 26, Math.sin(a) * 26);
        ctx.lineTo(Math.cos(a) * 40, Math.sin(a) * 40);
        ctx.stroke();
      }

      break;
    case "leaf":
      ctx.rotate(-Math.PI / 4);
      ctx.beginPath();
      ctx.ellipse(0, 0, 20, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "destination-out";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -32);
      ctx.lineTo(0, 34);
      ctx.stroke();
      break;
    case "key":
      ctx.beginPath();
      ctx.arc(0, -20, 15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(0, 40);
      ctx.moveTo(0, 26);
      ctx.lineTo(14, 26);
      ctx.moveTo(0, 38);
      ctx.lineTo(12, 38);
      ctx.stroke();
      break;
  }

  return canvas;
}

export interface FigureMotion {
  lift: number;
  tilt: number;
  spin: number;
  scale: number;
}

export const STILL: FigureMotion = { lift: 0, tilt: 0, spin: 0, scale: 1 };

const HOP_HEIGHT = 0.68;
const HOP_SECONDS = 0.5;
const RECOIL_SECONDS = 1;
const DISSOLVE_RISE = 2;
const DISSOLVE_TURNS = 8;

export function hop(seconds: number, hops = 2): FigureMotion {
  if (seconds <= 0 || seconds >= hops * HOP_SECONDS) {
    return STILL;
  }

  const phase = (seconds % HOP_SECONDS) / HOP_SECONDS;
  const lift = HOP_HEIGHT * Math.sin(phase * Math.PI);

  return {
    lift,
    tilt: 0,
    spin: 0,
    scale: 1 + 0.05 * Math.sin(phase * Math.PI * 2),
  };
}

export function recoil(seconds: number): FigureMotion {
  if (seconds <= 0 || seconds >= RECOIL_SECONDS) {
    return STILL;
  }

  const fade = (1 - seconds / RECOIL_SECONDS) ** 2;

  return {
    lift: 0,
    tilt: -Math.sin(seconds * 12) * 0.32 * fade,
    spin: 0,
    scale: 1,
  };
}

export function dissolve(progress: number): FigureMotion {
  const t = Math.min(1, Math.max(0, progress));

  if (t <= 0) {
    return STILL;
  }

  return {
    lift: DISSOLVE_RISE * t * t,
    tilt: 0,
    spin: DISSOLVE_TURNS * t * t,
    scale: 1 - t * t * (3 - 2 * t),
  };
}

export interface Figure {
  group: Group;
  poseHead(size: number, turn: number): void;
  setAway(away: boolean): void;
  setGlow(color: Color, level: number): void;
  dispose(): void;
}

function artToken(token: string): ArtToken {
  const name = token.slice(6);

  if (!isArtToken(name)) {
    throw new Error(`Unknown art token ${token}`);
  }

  return name;
}

export const EMBLEM = { size: 0.226, y: 0.845, z: 0.218, tilt: 0.16 };

export function figure(
  p: Palette,
  avatar: Avatar,
  emblems: EmblemTextures,
): Figure {
  const bin = new Bin();
  const group = new Group();
  const cloakColor = p[artToken(CLOAK_TOKENS[avatar.cloak])].clone();
  const skinColor = p[artToken(SKIN_TOKENS[avatar.skin])].clone();
  const luminance =
    0.2126 * skinColor.r + 0.7152 * skinColor.g + 0.0722 * skinColor.b;
  const lift = Math.max(0, 1 - luminance / 0.25) * 1.1;
  const skin = standard(bin, skinColor, {
    flat: false,
    roughness: 0.8,
    emissive: skinColor,
    emissiveIntensity: lift,
  });
  const { body, head } = costume(bin, p, avatar, cloakColor, skin);

  group.add(body, head);

  const emblemMat = bin.add(
    new MeshBasicMaterial({
      map: emblems.get(avatar.emblem),
      color: p.gold.clone().multiplyScalar(1.5),
      transparent: true,
      depthWrite: false,
    }),
  );
  const emblem = new Mesh(
    bin.add(new PlaneGeometry(EMBLEM.size, EMBLEM.size)),
    emblemMat,
  );

  emblem.position.set(0, EMBLEM.y, EMBLEM.z);
  emblem.rotation.x = EMBLEM.tilt;
  group.add(emblem);

  const tinted: Array<{
    material: MeshStandardMaterial | MeshBasicMaterial;
    color: Color;
  }> = [];

  group.traverse((node) => {
    if (!isMesh(node) || Array.isArray(node.material)) {
      return;
    }

    const m = node.material;

    if (isColorMaterial(m) && !tinted.some((t) => t.material === m)) {
      tinted.push({ material: m, color: m.color.clone() });
    }
  });
  const grey = p["stone-shade"];
  const lit: Array<{
    material: MeshStandardMaterial;
    emissive: Color;
    k: number;
  }> = [];

  for (const { material } of tinted) {
    if ("emissive" in material) {
      lit.push({
        material,
        emissive: material.emissive.clone(),
        k: material.emissiveIntensity,
      });
    }
  }

  let glowLevel = -1;

  return {
    group,
    poseHead(size, turn) {
      head.scale.setScalar(size);
      head.position.y = NECKLINE * (1 - size);
      head.rotation.y = turn;
    },
    setAway(away) {
      for (const { material, color } of tinted) {
        material.color.copy(color);

        if (away) {
          material.color.lerp(grey, 0.65);
        }

        material.transparent = away || material === emblemMat;
        material.opacity = away ? 0.55 : 1;
      }
    },
    setGlow(color, level) {
      if (Math.abs(level - glowLevel) < 0.002) {
        return;
      }

      glowLevel = level;

      for (const { material, emissive, k } of lit) {
        material.emissive.copy(emissive).multiplyScalar(k).lerp(color, level);
        material.emissiveIntensity = 1;
      }
    },
    dispose() {
      bin.dispose();
    },
  };
}
