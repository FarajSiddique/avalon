import type { Color } from "three";
import { context2d } from "../guards";
import type { Palette } from "../palette";
import type { MoonFace, MoonTone } from "./quest-track-layout";

const SIZE = 256;

const css = (c: Color) => `#${c.getHexString()}`;

function fillOf(tone: MoonTone, p: Palette): Color {
  switch (tone) {
    case "dim":
      return p["sky-mid"];
    case "lit":
      return p["sky-low"];
    case "success":
      return p.success;
    case "fail":
      return p.fail;
    case "dark":
      return p["sky-top"];
  }
}

export function drawMoon(
  face: MoonFace,
  p: Palette,
  font: string,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");

  canvas.width = canvas.height = SIZE;
  const ctx = context2d(canvas);
  const c = SIZE / 2;
  const ink = p["sky-top"];

  ctx.lineJoin = ctx.lineCap = "round";
  ctx.fillStyle = css(fillOf(face.tone, p));
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.strokeStyle = css(
    face.tone === "lit" ? p["fire-glow"] : p["sky-horizon"],
  );
  ctx.globalAlpha = face.tone === "dark" ? 0.35 : 0.7;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(c, c, SIZE * 0.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  if (face.crack) {
    ctx.strokeStyle = css(ink);
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(c - 112, c - 46);
    ctx.lineTo(c - 70, c - 30);
    ctx.lineTo(c - 58, c + 6);
    ctx.lineTo(c - 22, c + 18);
    ctx.lineTo(c + 4, c + 62);
    ctx.lineTo(c + 40, c + 74);
    ctx.lineTo(c + 64, c + 108);
    ctx.moveTo(c - 58, c + 6);
    ctx.lineTo(c - 92, c + 40);
    ctx.moveTo(c + 4, c + 62);
    ctx.lineTo(c - 6, c + 104);
    ctx.stroke();
  }

  ctx.strokeStyle = css(ink);
  ctx.lineWidth = 26;

  switch (face.sigil) {
    case "numeral":
      ctx.fillStyle = css(face.tone === "lit" ? p["fire-core"] : p.moon);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `600 150px ${font}`;
      ctx.fillText(String(face.numeral ?? ""), c, c + 8);
      break;
    case "check":
      ctx.beginPath();
      ctx.moveTo(c - 56, c + 2);
      ctx.lineTo(c - 14, c + 46);
      ctx.lineTo(c + 62, c - 44);
      ctx.stroke();
      break;
    case "cross":
      ctx.beginPath();
      ctx.moveTo(c - 48, c - 48);
      ctx.lineTo(c + 48, c + 48);
      ctx.moveTo(c + 48, c - 48);
      ctx.lineTo(c - 48, c + 48);
      ctx.stroke();
      break;
    case "none":
      break;
  }

  return canvas;
}
