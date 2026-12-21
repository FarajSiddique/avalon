import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  ClampToEdgeWrapping,
  type Color,
  DoubleSide,
  Group,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Points,
  RepeatWrapping,
  RGFormat,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  UniformsLib,
  UnsignedByteType,
  UniformsUtils,
  type Camera,
  type IUniform,
  type PerspectiveCamera,
  type Object3D,
  type Texture,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from "three";
import { seededRandom } from "@/components/art/seeded";
import { at, context2d } from "./guards";
import type { Palette } from "./palette";
import type { Layout } from "./types";

export { seededRandom };

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43_758.5453;

  return s - Math.floor(s);
}

export function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm2(x: number, y: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;

  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x * freq, y * freq);
    freq *= 2.03;
    amp *= 0.5;
  }

  return sum / (1 - 0.5 ** octaves);
}

export const SKY_MOON = {
  direction: new Vector3(-0.245, 0.238, -1).normalize(),
  radius: 0.045,
} as const;

const glslVec3 = (v: Vector3) =>
  `vec3(${v.x.toFixed(5)}, ${v.y.toFixed(5)}, ${v.z.toFixed(5)})`;

const GLSL_NOISE = /* glsl */ `
float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + 17.0;
    a *= 0.5;
  }
  return s;
}
`;

export function flicker(t: number, seed = 0): number {
  return (
    1 +
    0.08 * Math.sin(t * 9.1 + seed) +
    0.06 * Math.sin(t * 15.7 + seed * 2) +
    0.05 * Math.sin(t * 23.3 + seed * 3)
  );
}

function isDisposable(value: unknown): value is { dispose(): void } {
  return (
    typeof value === "object" &&
    value !== null &&
    "dispose" in value &&
    typeof value.dispose === "function"
  );
}

export class Bin {
  private items: Array<{ dispose(): void }> = [];
  add<T extends { dispose(): void }>(item: T): T {
    this.items.push(item);

    return item;
  }

  addTree(root: Object3D): void {
    root.traverse((node) => {
      const geometry: unknown = "geometry" in node ? node.geometry : undefined;
      const material: unknown = "material" in node ? node.material : undefined;
      const materials: Array<unknown> = Array.isArray(material)
        ? material
        : [material];

      if (isDisposable(geometry)) {
        this.add(geometry);
      }

      for (const m of materials) {
        if (isDisposable(m)) {
          this.add(m);
        }
      }
    });
  }

  dispose(): void {
    for (const item of new Set(this.items)) {
      item.dispose();
    }

    this.items = [];
  }
}

export function glowTexture(bin: Bin, falloff = 2.2): Texture {
  const size = 128;
  const canvas = document.createElement("canvas");

  canvas.width = canvas.height = size;
  const ctx = context2d(canvas);
  const image = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const d = Math.min(1, Math.sqrt(dx * dx + dy * dy) * 2);
      const v = Math.pow(1 - d, falloff);
      const i = (y * size + x) * 4;

      image.data[i] = image.data[i + 1] = image.data[i + 2] = 255;
      image.data[i + 3] = Math.round(v * 255);
    }
  }

  ctx.putImageData(image, 0, 0);
  const texture = bin.add(new CanvasTexture(canvas));

  texture.colorSpace = SRGBColorSpace;

  return texture;
}

export function glowSprite(
  bin: Bin,
  texture: Texture,
  color: Color,
  scale: number,
  opacity = 1,
): Sprite {
  const material = bin.add(
    new SpriteMaterial({
      map: texture,
      color,
      transparent: true,
      opacity,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  const sprite = new Sprite(material);

  sprite.scale.setScalar(scale);

  return sprite;
}

export interface GlowBillboards {
  object: Mesh;
  opacity: IUniform<number>;
}

export function glowBillboards(
  bin: Bin,
  texture: Texture,
  color: Color,
  scale: number,
  opacity: number,
  centres: ReadonlyArray<Vector3>,
): GlowBillboards {
  const positions = new Float32Array(centres.length * 12);
  const corners = new Float32Array(centres.length * 8);
  const uvs = new Float32Array(centres.length * 8);
  const index: Array<number> = [];
  const square = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ] as const;

  centres.forEach((centre, i) => {
    square.forEach(([u, v], k) => {
      positions.set([centre.x, centre.y, centre.z], (i * 4 + k) * 3);
      corners.set([u * scale, v * scale], (i * 4 + k) * 2);
      uvs.set([u + 0.5, v + 0.5], (i * 4 + k) * 2);
    });
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });

  const geometry = bin.add(new BufferGeometry());

  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("corner", new BufferAttribute(corners, 2));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();

  if (geometry.boundingSphere) {
    geometry.boundingSphere.radius += scale;
  }

  const level: IUniform<number> = { value: opacity };
  const material = bin.add(
    new ShaderMaterial({
      uniforms: {
        ...UniformsUtils.clone(UniformsLib.fog),
        diffuse: { value: color },
        map: { value: texture },
        opacity: level,
      },
      vertexShader: /* glsl */ `
        attribute vec2 corner;
        varying vec2 vUv;
        #include <common>
        #include <fog_pars_vertex>
        void main() {
          vUv = uv;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          mvPosition.xy += corner;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 diffuse;
        uniform float opacity;
        uniform sampler2D map;
        varying vec2 vUv;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          gl_FragColor = vec4(diffuse, opacity) * texture2D(map, vUv);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      fog: true,
    }),
  );

  return { object: new Mesh(geometry, material), opacity: level };
}

const CLOUD_LOW = -0.05;
const CLOUD_HIGH = 0.55;
const CLOUD_UV = /* glsl */ `
  const float CLOUD_LOW = ${CLOUD_LOW.toFixed(2)};
  const float CLOUD_HIGH = ${CLOUD_HIGH.toFixed(2)};
  const float TURN = 6.28318530718;
`;

export function bakeClouds(bin: Bin, renderer: WebGLRenderer): Texture {
  const target = bin.add(
    new WebGLRenderTarget(
      Math.min(4096, renderer.capabilities.maxTextureSize),
      512,
      {
        format: RGFormat,
        type: UnsignedByteType,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        wrapS: RepeatWrapping,
        wrapT: ClampToEdgeWrapping,
        generateMipmaps: false,
        depthBuffer: false,
      },
    ),
  );
  const painter = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${CLOUD_UV}
      ${GLSL_NOISE}
      varying vec2 vUv;
      void main() {
        float az = (vUv.x - 0.5) * TURN;
        float h = mix(CLOUD_LOW, CLOUD_HIGH, vUv.y);
        float across = sqrt(1.0 - h * h);
        vec2 sky = vec2(cos(az), sin(az)) * across / max(0.35, h + 0.64);
        float vapour = fbm(5.0 * sky + 0.6 * fbm(sky * 7.0));
        float cloud = fbm(sky * 16.0 + vapour * 1.7);
        gl_FragColor = vec4(vapour, cloud, 0.0, 1.0);
      }
    `,
  });
  const canvas = new Mesh(new PlaneGeometry(2, 2), painter);
  const previous = renderer.getRenderTarget();

  canvas.frustumCulled = false;
  renderer.setRenderTarget(target);
  renderer.render(canvas, new OrthographicCamera());
  renderer.setRenderTarget(previous);
  canvas.geometry.dispose();
  painter.dispose();

  return target.texture;
}

export function skyDome(
  bin: Bin,
  p: Palette,
  clouds: Texture,
  options: { glowDir?: Vector3; glowColor?: Color; radius?: number } = {},
): Mesh {
  const material = bin.add(
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: {
        uClouds: { value: clouds },
        uMoon: { value: p.moon },
        uCloud: { value: p["cloud-bright"] },
        uRose: { value: p["cloud-edge-dim"] },
        uTop: { value: p["sky-top"] },
        uMid: { value: p["sky-mid"] },
        uLow: { value: p["sky-low"] },
        uHorizon: { value: p["sky-horizon"] },
        uGlowDir: {
          value: (options.glowDir ?? new Vector3(0, 0.2, -1)).normalize(),
        },
        uGlow: { value: options.glowColor ?? p["cloud-edge-dim"] },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uMid, uLow, uHorizon, uGlowDir, uGlow, uCloud, uRose, uMoon;
        uniform sampler2D uClouds;
        ${CLOUD_UV}
        varying vec3 vDir;
        float rand(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 c = mix(uHorizon, uLow, smoothstep(-0.02, 0.12, h));
          c = mix(c, uMid, smoothstep(0.08, 0.38, h));
          c = mix(c, uTop, smoothstep(0.35, 0.9, h));
          float g = max(dot(normalize(vDir), uGlowDir), 0.0);
          c += uGlow * pow(g, 6.0) * 0.35;
          if (h > -0.05) {
            vec2 baked = texture2D(uClouds, vec2(
              atan(d.z, d.x) / TURN + 0.5,
              (h - CLOUD_LOW) / (CLOUD_HIGH - CLOUD_LOW)
            )).rg;
            float vapour = baked.r;
            float band = 1.0 - smoothstep(0.0, 0.25, abs(h - 0.21 + 0.08 * d.x));
            c += mix(uCloud, uRose, 0.28) * band * smoothstep(0.32, 0.84, vapour) * 0.52;
            float cloud = baked.g;
            c += uCloud * smoothstep(0.48, 0.8, cloud) * band * 0.36;
            vec3 moon = ${glslVec3(SKY_MOON.direction)};
            float r = distance(d,moon);
            float cut = distance(d,normalize(moon + vec3(0.019, 0.012, 0.0)));
            float silver = (1.0 - smoothstep(0.043, 0.045, r)) * smoothstep(0.039, 0.041, cut);
            c += uMoon * (1.06 * silver + 0.14 * exp(-r * 17.0));
          }
          c += (rand(gl_FragCoord.xy) - 0.5) / 420.0;
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    }),
  );
  const geometry = bin.add(new SphereGeometry(options.radius ?? 500, 48, 24));
  const mesh = new Mesh(geometry, material);

  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  return mesh;
}

interface Twinkling {
  object: Points;
  update(time: number): void;
}

export function starField(
  bin: Bin,
  p: Palette,
  options: {
    count: number;
    seed: number;
    radius?: number;
    minY?: number;
    size?: number;
  },
): Twinkling {
  const random = seededRandom(options.seed);
  const radius = options.radius ?? 450;
  const positions = new Float32Array(options.count * 3);
  const colors = new Float32Array(options.count * 3);
  const extra = new Float32Array(options.count * 2);
  const tints = [
    p.star,
    p.star,
    p.star,
    p["star-blue"],
    p["star-pink"],
    p["star-amber"],
  ];

  for (let i = 0; i < options.count; i++) {
    const y =
      (options.minY ?? 0.02) +
      Math.pow(random(), 0.8) * (1 - (options.minY ?? 0.02));
    const angle = random() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);

    positions.set(
      [Math.cos(angle) * r * radius, y * radius, Math.sin(angle) * r * radius],
      i * 3,
    );
    const tint = at(tints, Math.floor(random() * tints.length));

    colors.set([tint.r, tint.g, tint.b], i * 3);
    const big = random() > 0.93;

    extra.set(
      [(big ? 2.6 : 1) * (0.7 + random() * 0.9), random() * 100],
      i * 2,
    );
  }

  const geometry = bin.add(new BufferGeometry());

  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.setAttribute("extra", new BufferAttribute(extra, 2));
  const twinkleTime: IUniform<number> = { value: 0 };
  const material = bin.add(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexColors: true,
      uniforms: {
        uTime: twinkleTime,
        uSize: {
          value:
            (options.size ?? 2.2) *
            Math.min(window.devicePixelRatio || 1, 1.75),
        },
      },
      vertexShader: /* glsl */ `
        attribute vec2 extra;
        uniform float uTime, uSize;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vColor = color;
          float tw = 0.55 + 0.45 * sin(uTime * (0.6 + fract(extra.y) * 2.2) + extra.y);
          vTwinkle = tw;
          gl_PointSize = uSize * extra.x * (0.7 + 0.5 * tw);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r = length(d) * 2.0;
          float core = smoothstep(1.0, 0.0, r);
          float cross = max(0.0, 1.0 - abs(d.x) * 14.0) * max(0.0, 1.0 - abs(d.y) * 2.2)
                      + max(0.0, 1.0 - abs(d.y) * 14.0) * max(0.0, 1.0 - abs(d.x) * 2.2);
          float a = pow(core, 2.4) + cross * 0.35;
          gl_FragColor = vec4(vColor * (1.6 * vTwinkle), a);
        }
      `,
    }),
  );
  const object = new Points(geometry, material);

  object.frustumCulled = false;
  object.renderOrder = -9;

  return {
    object,
    update(time) {
      twinkleTime.value = time;
    },
  };
}

export interface Animated {
  object: Object3D;
  update(time: number, dt: number, camera: Camera): void;
}

export function flame(bin: Bin, p: Palette, height = 1): Animated {
  const group = new Group();
  const geometry = bin.add(new PlaneGeometry(1, 1.6, 1, 1));

  geometry.translate(0, 0.8, 0);
  const material = bin.add(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOuter: { value: p["fire-outer"] },
        uMid: { value: p["fire-mid"] },
        uCore: { value: p["fire-core"] },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uOuter, uMid, uCore;
        varying vec2 vUv;
        ${GLSL_NOISE}
        void main() {
          vec2 uv = vUv;
          float y = uv.y;
          // Rising, wavering noise bends the tongue.
          float n = fbm(vec2(uv.x * 3.0, y * 2.4 - uTime * 2.2));
          float sway = (n - 0.5) * 0.35 * y;
          float x = (uv.x - 0.5 + sway) * 2.0;
          float width = mix(0.95, 0.0, pow(y, 0.8)) * (0.75 + 0.5 * n);
          float body = 1.0 - smoothstep(width * 0.6, width, abs(x));
          body *= smoothstep(0.0, 0.08, y) * (1.0 - smoothstep(0.55, 1.0, y + n * 0.25));
          float heat = body * (1.0 - y * 0.9) * (0.7 + n * 0.6);
          vec3 c = mix(uOuter, uMid, smoothstep(0.25, 0.6, heat));
          c = mix(c, uCore, smoothstep(0.6, 0.95, heat));
          gl_FragColor = vec4(c * (1.2 + heat), body * smoothstep(0.02, 0.2, heat));
        }
      `,
    }),
  );
  const tongues: Array<{ mesh: Mesh; time: IUniform<number> }> = [];

  for (const [w, h, x, z] of [
    [1.15, 1.0, 0, 0],
    [0.8, 0.8, 0.22, 0.12],
    [0.75, 0.75, -0.24, -0.08],
  ] as const) {
    const tongueMaterial = material.clone();
    const time: IUniform<number> = { value: 0 };

    tongueMaterial.uniforms.uTime = time;
    const mesh = new Mesh(geometry, tongueMaterial);

    bin.add(tongueMaterial);
    mesh.scale.set(w * height, h * height, 1);
    mesh.position.set(x * height, 0, z * height);
    mesh.renderOrder = 5;
    tongues.push({ mesh, time });
    group.add(mesh);
  }

  const world = new Vector3();
  const eye = new Vector3();

  return {
    object: group,
    update(time, _dt, camera) {
      camera.getWorldPosition(eye);
      tongues.forEach(({ mesh, time: tongueTime }, i) => {
        tongueTime.value = time + i * 3.7;
        mesh.getWorldPosition(world);
        mesh.lookAt(eye.x, world.y, eye.z);
      });
    },
  };
}

export function motes(
  bin: Bin,
  options: {
    count: number;
    seed: number;
    color: Color;
    altColor?: Color;
    origin: Vector3;
    spread: Vector3;
    rise: number;
    life: number;
    size: number;
    wander?: number;
  },
): Animated {
  const random = seededRandom(options.seed);
  const n = options.count;
  const base = new Float32Array(n * 3);
  const seeds = new Float32Array(n * 2);
  const colors = new Float32Array(n * 3);

  for (let i = 0; i < n; i++) {
    base.set(
      [
        options.origin.x + (random() * 2 - 1) * options.spread.x,
        options.origin.y + (random() * 2 - 1) * options.spread.y,
        options.origin.z + (random() * 2 - 1) * options.spread.z,
      ],
      i * 3,
    );
    seeds.set([random() * options.life, random() * 100], i * 2);
    const c =
      options.altColor && random() > 0.6 ? options.altColor : options.color;

    colors.set([c.r, c.g, c.b], i * 3);
  }

  const geometry = bin.add(new BufferGeometry());

  geometry.setAttribute("position", new BufferAttribute(base, 3));
  geometry.setAttribute("seed", new BufferAttribute(seeds, 2));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  const particleTime: IUniform<number> = { value: 0 };
  const material = bin.add(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexColors: true,
      uniforms: {
        uTime: particleTime,
        uRise: { value: options.rise },
        uLife: { value: options.life },
        uWander: { value: options.wander ?? 0.4 },
        uSize: {
          value: options.size * Math.min(window.devicePixelRatio || 1, 1.75),
        },
      },
      vertexShader: /* glsl */ `
        attribute vec2 seed;
        uniform float uTime, uRise, uLife, uWander, uSize;
        varying vec3 vColor;
        varying float vFade;
        void main() {
          vColor = color;
          float age = mod(uTime + seed.x, uLife) / uLife;
          vec3 p = position;
          p.y += age * uRise * uLife;
          float s = seed.y;
          p.x += sin(uTime * 0.7 + s) * uWander + sin(uTime * 1.9 + s * 2.0) * uWander * 0.3;
          p.z += cos(uTime * 0.6 + s * 1.3) * uWander;
          p.y += uRise == 0.0 ? sin(uTime * 0.9 + s) * uWander * 0.6 : 0.0;
          float blink = uRise == 0.0 ? smoothstep(0.2, 0.9, sin(uTime * (0.8 + fract(s) * 1.4) + s)) : 1.0;
          vFade = smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.6, 1.0, age)) * blink;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = uSize * (1.0 - age * 0.5) * (30.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vFade;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = pow(max(0.0, 1.0 - r), 2.0) * vFade;
          gl_FragColor = vec4(vColor * 2.2, a);
        }
      `,
    }),
  );
  const points = new Points(geometry, material);

  points.frustumCulled = false;
  points.renderOrder = 6;

  return {
    object: points,
    update(time) {
      particleTime.value = time;
    },
  };
}

export function puffTexture(bin: Bin, seed = 5): Texture {
  const size = 256;
  const canvas = document.createElement("canvas");

  canvas.width = canvas.height = size;
  const ctx = context2d(canvas);
  const random = seededRandom(seed);

  for (let i = 0; i < 14; i++) {
    const x = size * (0.22 + random() * 0.56);
    const y = size * (0.4 + random() * 0.25);
    const r = size * (0.12 + random() * 0.16);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);

    g.addColorStop(0, "rgba(255,255,255,0.55)");
    g.addColorStop(0.6, "rgba(255,255,255,0.3)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = bin.add(new CanvasTexture(canvas));

  texture.colorSpace = SRGBColorSpace;

  return texture;
}

export function frameCamera(
  camera: PerspectiveCamera,
  layout: Layout,
  options: { fov: number; tallFov?: number; shift: number },
): void {
  camera.aspect = layout.aspect;
  camera.fov =
    layout.aspect < 1 ? (options.tallFov ?? options.fov * 1.25) : options.fov;
  const half = ((camera.fov / 2) * Math.PI) / 180;

  camera.filmOffset = layout.wide
    ? -options.shift * 2 * camera.filmGauge * Math.tan(half) * layout.aspect
    : 0;
  camera.updateProjectionMatrix();
}
