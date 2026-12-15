import { CanvasTexture, SRGBColorSpace, type Color } from "three";
import { context2d } from "../guards";
import { type Bin, seededRandom } from "../kit";
import type { Palette } from "../palette";
import type { TableStyle } from "../scene-settings";

const turn = Math.PI * 2;
const css = (color: Color) => "#" + color.getHexString();

function circle(
  ctx: CanvasRenderingContext2D,
  r: number,
  width: number,
  c: Color,
) {
  ctx.strokeStyle = css(c);
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, turn);
  ctx.stroke();
}

function moonwell(ctx: CanvasRenderingContext2D, p: Palette) {
  const rand = seededRandom(788);
  const wash = ctx.createRadialGradient(0, 0, 120, 0, 0, 500);

  wash.addColorStop(0, css(p["sky-top"]));
  wash.addColorStop(0.45, css(p["hill-2"]));
  wash.addColorStop(0.8, css(p["sky-mid"]));
  wash.addColorStop(1, css(p["river"]));
  ctx.fillStyle = wash;
  ctx.fillRect(-500, -500, 1000, 1000);

  for (let i = 0; i < 1350; i++) {
    const a = rand() * turn;
    const r = rand() * 490;

    ctx.fillStyle = css(i % 5 ? p["star-blue"] : p["star-pink"]);
    ctx.globalAlpha = 0.2 + rand() * 0.75;
    ctx.beginPath();
    ctx.arc(Math.sin(a) * r, Math.cos(a) * r, rand() ** 4 * 2.2 + 0.5, 0, turn);
    ctx.fill();
  }

  ctx.globalAlpha = 1;
  const silver = p.steel;
  const blue = p["skin-frost"];

  for (const r of [169, 185, 205, 382, 403, 470, 490]) {
    circle(ctx, r, r === 403 ? 5 : 2, silver);
  }

  for (let i = 0; i < 10; i++) {
    ctx.rotate(turn / 10);
    ctx.strokeStyle = css(blue);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 186);
    ctx.bezierCurveTo(90, 228, 99, 305, 0, 394);
    ctx.bezierCurveTo(-99, 305, -90, 228, 0, 186);
    ctx.stroke();
    ctx.fillStyle = css(silver);
    ctx.beginPath();
    ctx.arc(0, 299, 43, 0, turn);

    if (i % 5 !== 0) {
      ctx.arc(i < 5 ? 15 : -15, 288, 36, 0, turn);
    }

    ctx.fill("evenodd");
    ctx.save();
    ctx.rotate(turn / 20);
    ctx.beginPath();
    ctx.moveTo(0, 206);
    ctx.lineTo(13, 295);
    ctx.lineTo(0, 379);
    ctx.lineTo(-13, 295);
    ctx.fillStyle = css(blue);
    ctx.fill();
    ctx.restore();
  }

  for (let i = 0; i < 120; i++) {
    ctx.rotate(turn / 120);
    ctx.strokeStyle = css(i % 6 ? blue : silver);
    ctx.lineWidth = i % 6 ? 2 : 5;
    ctx.beginPath();
    ctx.moveTo(0, 415);
    ctx.lineTo(0, i % 6 ? 435 : 460);
    ctx.stroke();

    if (i % 6 === 3) {
      ctx.fillStyle = css(silver);
      ctx.beginPath();
      ctx.arc(0, 452, 6, 0, turn);
      ctx.fill();
    }
  }
}

function briarwood(ctx: CanvasRenderingContext2D, p: Palette) {
  const rand = seededRandom(166);
  const wood = p["skin-umber"].clone().lerp(p.trunk, 0.33);
  const leaf = p["ground-lit-3"].clone().lerp(p["ground-lit-1"], 0.38);

  ctx.fillStyle = css(wood);
  ctx.fillRect(-500, -500, 1000, 1000);

  for (let i = 0; i < 20; i++) {
    ctx.rotate(turn / 20);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 510, 0, turn / 20);
    ctx.closePath();
    ctx.fillStyle = css(wood.clone().multiplyScalar(0.83 + rand() * 0.48));
    ctx.fill();
    ctx.strokeStyle = css(p.trunk);
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.clip();

    for (let j = 0; j < 90; j++) {
      const y = rand() * 172;

      ctx.strokeStyle = css(j % 2 ? p["skin-honey"] : p.trunk);
      ctx.globalAlpha = 0.1 + rand() * 0.18;
      ctx.lineWidth = rand() * 2.3;
      ctx.beginPath();
      ctx.moveTo(120, y * 0.55);
      ctx.bezierCurveTo(
        310,
        y * 0.64 + rand() * 20,
        390,
        y * 0.92,
        500,
        y + rand() * 14,
      );
      ctx.stroke();
    }

    ctx.restore();
  }

  circle(ctx, 441, 84, p["ground-lit-1"]);

  for (const r of [171, 190, 382, 400, 482, 494]) {
    circle(ctx, r, 4, p.gold);
  }

  for (let i = 0; i < 10; i++) {
    ctx.rotate(turn / 10);
    ctx.strokeStyle = css(p.gold);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 192);
    ctx.quadraticCurveTo(18, 265, 0, 375);
    ctx.stroke();

    for (const side of [-1, 1]) {
      for (let n = 0; n < 3; n++) {
        ctx.save();
        ctx.translate(side * 5, 210 + n * 44);
        ctx.scale(side, 1);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(8, 49, 44, 50, 67 - n * 6, 63);
        ctx.quadraticCurveTo(62, 15, 0, 0);
        ctx.fillStyle = css(leaf);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  for (let i = 0; i < 40; i++) {
    ctx.rotate(turn / 40);
    ctx.strokeStyle = css(p.gold);
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-35, 440);
    ctx.bezierCurveTo(-16, 399, 16, 399, 35, 440);
    ctx.bezierCurveTo(16, 481, -16, 481, -35, 440);
    ctx.stroke();
    ctx.fillStyle = css(p.window);
    ctx.beginPath();
    ctx.arc(0, 440, 6, 0, turn);
    ctx.fill();
  }
}

function starfall(ctx: CanvasRenderingContext2D, p: Palette) {
  const rand = seededRandom(39);

  const wash = ctx.createRadialGradient(0, 0, 120, 0, 0, 500);

  wash.addColorStop(0, css(p.trunk));
  wash.addColorStop(0.5, css(p["log-end"]));
  wash.addColorStop(0.82, css(p["stone-shade"]));
  wash.addColorStop(1, css(p.trunk));
  ctx.fillStyle = wash;
  ctx.fillRect(-500, -500, 1000, 1000);

  for (let i = 0; i < 1500; i++) {
    const radius = 150 + rand() * 360;
    const angle = rand() * turn;

    ctx.globalAlpha = rand() * 0.12;
    ctx.strokeStyle = css(i % 2 ? p["tent-shade"] : p.outline);
    ctx.lineWidth = 0.5 + rand() * 2;
    ctx.beginPath();
    ctx.ellipse(
      0,
      0,
      radius,
      radius * (0.984 + rand() * 0.03),
      angle,
      0,
      rand() * 1.5,
    );
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
  circle(ctx, 447, 70, p.trunk);
  circle(ctx, 396, 16, p.outline);
  circle(ctx, 188, 22, p.trunk);

  for (const radius of [166, 177, 201, 382, 404, 416, 478, 490]) {
    circle(ctx, radius, radius === 416 ? 5 : 2.4, p.gold);
  }

  ctx.lineJoin = "round";

  for (let i = 0; i < 10; i++) {
    ctx.rotate(turn / 10);
    ctx.fillStyle = css(p["stone-shade"]);
    ctx.strokeStyle = css(p.gold);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 365);
    ctx.lineTo(-43, 238);
    ctx.lineTo(0, 204);
    ctx.lineTo(43, 238);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = css(p["tent-shade"]);
    ctx.beginPath();
    ctx.moveTo(0, 355);
    ctx.lineTo(0, 218);
    ctx.lineTo(32, 242);
    ctx.fill();
    ctx.save();
    ctx.rotate(turn / 20);
    ctx.strokeStyle = css(p.outline);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 205);
    ctx.lineTo(0, 380);
    ctx.stroke();
    ctx.fillStyle = css(p.gold);
    ctx.beginPath();
    ctx.moveTo(0, 342);
    ctx.quadraticCurveTo(5, 303, 23, 300);
    ctx.quadraticCurveTo(5, 297, 0, 258);
    ctx.quadraticCurveTo(-5, 297, -23, 300);
    ctx.quadraticCurveTo(-5, 303, 0, 342);
    ctx.fill();
    ctx.restore();
  }

  for (let i = 0; i < 80; i++) {
    ctx.rotate(turn / 80);
    ctx.lineWidth = 3;
    ctx.strokeStyle = css(p.gold);
    ctx.beginPath();
    ctx.moveTo(-18, 449);
    ctx.lineTo(0, 430);
    ctx.lineTo(18, 449);
    ctx.lineTo(0, 467);
    ctx.closePath();
    ctx.stroke();

    if (i % 2 === 0) {
      ctx.fillStyle = css(p.window);
      ctx.beginPath();
      ctx.arc(0, 449, 5, 0, turn);
      ctx.fill();
    }
  }
}

export function tablePattern(
  bin: Bin,
  p: Palette,
  lite: boolean,
  style: TableStyle,
) {
  const canvas = document.createElement("canvas");

  canvas.width = canvas.height = lite ? 768 : 1536;
  const ctx = context2d(canvas);

  ctx.scale(canvas.width / 1000, canvas.height / 1000);
  ctx.translate(500, 500);
  const patterns = {
    Starfall: starfall,
    Moonwell: moonwell,
    Briarwood: briarwood,
  };

  patterns[style](ctx, p);
  const texture = bin.add(new CanvasTexture(canvas));

  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;

  return texture;
}
