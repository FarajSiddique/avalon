import {
  AdditiveBlending,
  CircleGeometry,
  type Color,
  ExtrudeGeometry,
  Group,
  type IUniform,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  OctahedronGeometry,
  type PerspectiveCamera,
  Quaternion,
  RingGeometry,
  type Scene,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  type Sprite,
  TorusGeometry,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { endingScript, type EndingScript } from "@/components/table/timelines";
import { dissolve, type FigureMotion, hop, recoil, STILL } from "../avatar";
import { at as nth } from "../guards";
import {
  type Bin,
  glowSprite,
  glowTexture,
  seededRandom,
  SKY_MOON,
} from "../kit";
import type { Palette } from "../palette";
import { HEAD, type Seating } from "../seating";
import {
  endingCast,
  type EndingCast,
  type TableEnding,
  type TableShot,
} from "../types";
import {
  copyPose,
  makePose,
  mixPose,
  type Pose,
  shotPose,
  type ShotInput,
} from "./table-shots";

const SHARDS = 320;
const BEADS = 14;
const PULSES = 3;
const PULSE_GAP = 230;
const PULSE_LIFE = 2600;
const SHARD_LIFE = 2450;
const SHARD_STRETCH = 3.3;
const GRAVITY = -7.5e-6;
const CHEST = HEAD * 0.6;
const RISE_FROM = 2.15;
const RISE_TO = 4.55;
const SPIRAL = 0.76;
const SPIRAL_SPEED = 7e-3;
const SEAL_TURN = 4.2e-4;
const NIGHT = 0.5;
const ECLIPSE_DISTANCE = 480;
const ECLIPSE_AT = SKY_MOON.direction.clone().multiplyScalar(ECLIPSE_DISTANCE);
const ECLIPSE_RADIUS = 4;
const ECLIPSE_SCALE =
  (SKY_MOON.radius * 1.15 * ECLIPSE_DISTANCE) / ECLIPSE_RADIUS;
const DAWN_AT = new Vector3(0, 7, -96);
const UP = new Vector3(0, 1, 0);

interface Shard {
  dir: Vector3;
  speed: number;
  delay: number;
  spin: number;
  size: number;
  late: boolean;
}

interface Places {
  assassin: Vector3 | null;
  named: Vector3 | null;
  merlin: Vector3 | null;
}

export class EndingView {
  private group = new Group();
  private source: TableEnding | null = null;
  private cast: EndingCast | null = null;
  private script: EndingScript | null = null;
  private now = 0;
  private places: Places = { assassin: null, named: null, merlin: null };
  private charm: Mesh;
  private charmMat: MeshBasicMaterial;
  private corona: Sprite;
  private seal = new Group();
  private sealMat: MeshBasicMaterial;
  private beads: InstancedMesh;
  private beadMat: MeshBasicMaterial;
  private shield: Mesh;
  private shieldLevel: IUniform<number> = { value: 0 };
  private shieldPhase: IUniform<number> = { value: 0 };
  private pulses: Array<{ mesh: Mesh; material: MeshBasicMaterial }> = [];
  private shards: InstancedMesh | null;
  private shardPlan: Array<Shard> = [];
  private eclipse = new Group();
  private eclipseRing: Mesh;
  private eclipseRingMat: MeshBasicMaterial;
  private eclipseDiscMat: MeshBasicMaterial;
  private eclipseAura: Sprite;
  private dawn: Sprite;
  private gold: Color;
  private good: Color;
  private evil: Color;
  private cream: Color;
  private poseFrom = makePose();
  private poseTo = makePose();
  private origin = new Vector3();
  private spot = new Vector3();
  private velocity = new Vector3();
  private matrix = new Matrix4();
  private turn = new Quaternion();
  private size = new Vector3();

  constructor(
    p: Palette,
    bin: Bin,
    scene: Scene,
    private seating: Seating,
    withShards = true,
  ) {
    this.gold = p.charm.clone().multiplyScalar(1.6);
    this.good = p.good.clone().multiplyScalar(1.5);
    this.evil = p.evil.clone().multiplyScalar(1.5);
    this.cream = p.star.clone().multiplyScalar(1.3);
    const glow = glowTexture(bin, 2.4);
    const star = bin.add(starGeometry());

    this.charmMat = bin.add(
      new MeshBasicMaterial({ color: this.gold.clone(), fog: false }),
    );
    this.charm = new Mesh(star, this.charmMat);
    this.charm.name = "ending-charm";
    this.corona = glowSprite(bin, glow, p.charm, 1.7, 0.9);
    this.corona.material.fog = false;
    this.charm.add(this.corona);

    this.sealMat = bin.add(
      new MeshBasicMaterial({
        color: this.gold.clone(),
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );

    [1.15, 1.32, 1.5].forEach((radius, i) => {
      const ring = new Mesh(
        bin.add(new TorusGeometry(radius, 0.028, 8, 96)),
        this.sealMat,
      );

      ring.rotation.set(i * 0.5, i * 0.9, 0);
      this.seal.add(ring);
    });

    this.beadMat = bin.add(
      new MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    this.beads = new InstancedMesh(star, this.beadMat, BEADS);

    for (let i = 0; i < BEADS; i++) {
      const a = (i / BEADS) * Math.PI * 2;

      this.matrix.compose(
        this.spot.set(Math.cos(a) * 1.32, Math.sin(a) * 1.32, 0),
        this.turn.identity(),
        this.size.setScalar(0.32),
      );
      this.beads.setMatrixAt(i, this.matrix);
      this.beads.setColorAt(i, i % 2 ? this.cream : this.gold);
    }

    this.seal.add(this.beads);
    this.seal.name = "ending-seal";

    this.shield = new Mesh(
      bin.add(new SphereGeometry(1, 48, 32)),
      bin.add(shieldMaterial(this.good, this.shieldLevel, this.shieldPhase)),
    );
    this.shield.name = "ending-shield";

    const pulseGeo = bin.add(new RingGeometry(0.86, 1, 72));

    for (let i = 0; i < PULSES; i++) {
      const material = bin.add(
        new MeshBasicMaterial({
          color: this.gold.clone(),
          transparent: true,
          opacity: 0,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      const mesh = new Mesh(pulseGeo, material);

      mesh.rotation.x = -Math.PI / 2;
      mesh.name = "ending-pulse";
      this.pulses.push({ mesh, material });
    }

    this.shards = withShards ? this.makeShards(bin) : null;

    this.eclipseDiscMat = bin.add(
      new MeshBasicMaterial({ color: p.eclipse, fog: false }),
    );
    const disc = new Mesh(
      bin.add(new CircleGeometry(ECLIPSE_RADIUS, 72)),
      this.eclipseDiscMat,
    );

    this.eclipseRingMat = bin.add(
      new MeshBasicMaterial({
        color: this.evil.clone(),
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    this.eclipseRing = new Mesh(
      bin.add(new TorusGeometry(ECLIPSE_RADIUS, 0.16, 12, 120)),
      this.eclipseRingMat,
    );
    this.eclipseRing.position.z = 0.05;
    this.eclipseAura = glowSprite(bin, glow, p.evil, ECLIPSE_RADIUS * 6, 0);
    this.eclipseAura.material.fog = false;
    this.eclipseAura.position.z = -2;
    this.eclipse.add(this.eclipseAura, disc, this.eclipseRing);
    this.eclipse.position.copy(ECLIPSE_AT);
    this.eclipse.name = "ending-eclipse";

    this.dawn = glowSprite(bin, glow, p.charm, 1, 0);
    this.dawn.material.fog = false;
    this.dawn.scale.set(150, 46, 1);
    this.dawn.position.copy(DAWN_AT);
    this.dawn.name = "ending-dawn";

    this.group.add(
      this.charm,
      this.seal,
      this.shield,
      ...(this.shards ? [this.shards] : []),
      this.eclipse,
      this.dawn,
      ...this.pulses.map((pulse) => pulse.mesh),
    );
    this.group.name = "ending";
    this.hideAll();
    scene.add(this.group);
  }

  prepare(
    renderer: WebGLRenderer,
    camera: PerspectiveCamera,
    scene: Scene,
    composed: boolean,
  ) {
    const target = composed ? new WebGLRenderTarget(1, 1) : null;
    const current = renderer.getRenderTarget();

    renderer.setRenderTarget(target);
    renderer.compile(scene, camera);
    this.upload(renderer, camera, scene);
    renderer.setRenderTarget(current);
    target?.dispose();
  }

  private upload(
    renderer: WebGLRenderer,
    camera: PerspectiveCamera,
    scene: Scene,
  ): void {
    const kept = new Map<
      Object3D,
      { frustumCulled: boolean; visible: boolean }
    >();

    scene.traverse((object) => {
      kept.set(object, {
        frustumCulled: object.frustumCulled,
        visible: object.visible,
      });
      object.frustumCulled = false;
      object.visible = true;
    });
    renderer.render(scene, camera);

    for (const [object, { frustumCulled, visible }] of kept) {
      object.frustumCulled = frustumCulled;
      object.visible = visible;
    }
  }

  set(ending: TableEnding | null): void {
    if (ending?.phase === this.source?.phase) {
      this.source = ending;

      return;
    }

    this.source = ending;
    this.cast = ending ? endingCast(ending.phase) : null;
    this.script = ending ? endingScript(ending.phase) : null;
    this.paint();
  }

  active(): boolean {
    return this.cast !== null;
  }

  update(camera: PerspectiveCamera): void {
    const cast = this.cast;
    const script = this.script;

    if (!cast || !script || !this.source) {
      this.hideAll();

      return;
    }

    const end = script.beats.end;

    this.now = Math.min(end, Math.max(0, this.source.elapsed()));
    this.findPlaces(cast);
    const t = this.now;

    if (cast.kind === "short") {
      this.hideAll();
      this.updateSky(smooth(0, 1200, t), 0, camera);

      return;
    }

    const strike = script.beats.strike;
    const good = cast.winner === "good";

    this.updateCharm(t, strike, good);
    this.updateSeal(t, strike, good, camera);
    this.updateShield(t, strike, good);
    this.updatePulses(t, strike);
    this.updateShards(t, strike, good);
    this.updateSky(
      good ? 0 : smooth(strike + 300, strike + 1800, t),
      good ? smooth(script.beats.verdict, end, t) : 0,
      camera,
    );
  }

  dim(): number {
    const cast = this.cast;
    const script = this.script;

    if (!cast || !script) {
      return 1;
    }

    const t = this.now;
    const { verdict, end } = script.beats;
    const back = cast.kind === "short" ? 1500 : verdict;
    const down = cast.kind === "short" ? 400 : 600;

    return 1 - (1 - NIGHT) * smooth(0, down, t) * (1 - smooth(back, end, t));
  }

  pose(out: Pose, base: Pose, input: ShotInput): boolean {
    const cast = this.cast;
    const script = this.script;

    if (!cast || !script) {
      return false;
    }

    const t = this.now;
    const at = { ...input, namedId: cast.namedId, merlinId: cast.merlinId };
    const shot = (pose: Pose, name: TableShot) => shotPose(pose, name, at);

    if (cast.kind === "short") {
      copyPose(this.poseFrom, base);
      shot(this.poseTo, "wide");
      mixPose(out, this.poseFrom, this.poseTo, ease(0, 1200, t));

      return true;
    }

    const strike = script.beats.strike;

    if (t < 1300) {
      copyPose(this.poseFrom, base);
      shot(this.poseTo, "named");
      mixPose(out, this.poseFrom, this.poseTo, ease(400, 1300, t));

      return true;
    }

    if (cast.winner === "evil") {
      shot(this.poseFrom, "named");
      shot(this.poseTo, "wide");
      mixPose(
        out,
        this.poseFrom,
        this.poseTo,
        ease(strike + 200, strike + 1400, t),
      );

      return true;
    }

    if (t < strike + 1800) {
      shot(this.poseFrom, "named");
      shot(this.poseTo, "merlin");
      mixPose(
        out,
        this.poseFrom,
        this.poseTo,
        ease(strike + 400, strike + 1200, t),
      );

      return true;
    }

    shot(this.poseFrom, "merlin");
    shot(this.poseTo, "wide");
    mixPose(
      out,
      this.poseFrom,
      this.poseTo,
      ease(strike + 1800, strike + 2800, t),
    );

    return true;
  }

  motion(id: string): FigureMotion | null {
    const cast = this.cast;
    const script = this.script;

    if (!cast || !script || this.now >= script.beats.end) {
      return null;
    }

    const t = this.now;
    const { strike, verdict, end } = script.beats;
    const winners = cast.winner === "good" ? cast.goodIds : cast.evilIds;
    const place = winners.indexOf(id);

    if (place >= 0 && t >= verdict) {
      const step = Math.min(0.12, 0.4 / Math.max(1, winners.length));

      return hop((t - verdict) / 1000 - place * step);
    }

    if (cast.kind === "short" || id !== cast.namedId) {
      return STILL;
    }

    if (cast.winner === "good") {
      return recoil((t - strike) / 1000);
    }

    const gone = smooth(strike + 100, strike + 1600, t);
    const back = smooth(verdict + 600, end, t);

    return dissolve(gone * (1 - back));
  }

  private makeShards(bin: Bin): InstancedMesh {
    const material = bin.add(
      new MeshBasicMaterial({
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    const shards = new InstancedMesh(
      bin.add(new OctahedronGeometry(0.07)),
      material,
      SHARDS,
    );

    shards.name = "ending-shards";
    shards.frustumCulled = false;
    const random = seededRandom(73);

    for (let i = 0; i < SHARDS; i++) {
      const theta = random() * Math.PI * 2;
      const lift = 0.25 + random() * 0.75;
      const flat = Math.sqrt(1 - lift * lift);

      this.shardPlan.push({
        dir: new Vector3(Math.cos(theta) * flat, lift, Math.sin(theta) * flat),
        speed: 2.4e-3 + random() * 4.2e-3,
        delay: random() * PULSE_GAP,
        spin: random() * Math.PI * 2,
        size: 0.6 + random() * 0.8,
        late: i % 2 === 1,
      });
      shards.setColorAt(i, this.cream);
      shards.setMatrixAt(i, this.matrix.identity());
    }

    return shards;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.shards?.dispose();
    this.beads.dispose();
  }

  private paint(): void {
    const cast = this.cast;

    if (!cast) {
      return;
    }

    const tone = cast.winner === "good" ? this.good : this.evil;

    for (const pulse of this.pulses) {
      pulse.material.color.copy(tone);
    }

    const shards = this.shards;

    if (!shards) {
      return;
    }

    for (let i = 0; i < SHARDS; i++) {
      const pick = i % 5;

      shards.setColorAt(
        i,
        pick < 3 ? tone : pick === 3 ? this.gold : this.cream,
      );
    }

    if (shards.instanceColor) {
      shards.instanceColor.needsUpdate = true;
    }
  }

  private hideAll(): void {
    for (const child of this.group.children) {
      child.visible = false;
    }
  }

  private findPlaces(cast: EndingCast): void {
    const standing = this.seating.standing();
    const find = (id: string | null): Vector3 | null =>
      id === null ? null : (standing.find((s) => s.id === id)?.at ?? null);

    this.places.assassin = find(cast.assassinId);
    this.places.named = find(cast.namedId);
    this.places.merlin = find(cast.merlinId);
  }

  private chestOf(at: Vector3 | null, out: Vector3): Vector3 {
    return at ? out.set(at.x, CHEST, at.z) : out.set(0, CHEST, 0);
  }

  private updateCharm(t: number, strike: number, good: boolean): void {
    const named = this.chestOf(this.places.named, this.spot);
    const start = this.places.assassin ?? this.origin.set(0, 0, 0);
    const spin = t * SPIRAL_SPEED;
    const rise = RISE_FROM + (RISE_TO - RISE_FROM) * smooth(0, 1000, t);
    const pulse = 0.73 + 0.28 * Math.sin(t * 8e-3) ** 2;
    const charm = this.charm;

    charm.visible = true;
    this.charmMat.color.copy(this.gold);
    let size = smooth(0, 320, t) * pulse;

    if (t < strike) {
      const spiral = this.velocity.set(
        start.x * 0.82 + Math.cos(spin) * SPIRAL,
        rise,
        start.z * 0.82 + Math.sin(spin) * SPIRAL,
      );
      const fly = ease(900, 2000, t);

      charm.position.lerpVectors(spiral, named, fly);
      charm.position.y += Math.sin(fly * Math.PI) * 1.2;
    } else if (!good) {
      charm.position.copy(named);
      size *= 1 - smooth(strike, strike + 360, t);
    } else {
      const merlin = this.chestOf(this.places.merlin, this.velocity);
      const fly = ease(strike, strike + 1200, t);

      merlin.y = CHEST + 1.25;
      charm.position.lerpVectors(named, merlin, fly);
      charm.position.y += Math.sin(fly * Math.PI) * 3.1;
      this.charmMat.color.lerpColors(
        this.gold,
        this.good,
        smooth(strike, strike + 300, t),
      );
      size *= 1 - smooth(strike + 1200, strike + 1500, t);
    }

    charm.visible = size > 0.01;
    charm.scale.setScalar(Math.max(0.001, size));
    charm.rotation.set(0, t * 2.4e-3, 0);
    this.corona.material.color.copy(this.charmMat.color);
  }

  private updateSeal(
    t: number,
    strike: number,
    good: boolean,
    camera: PerspectiveCamera,
  ): void {
    const named = this.chestOf(this.places.named, this.spot);
    let level = smooth(500, 1400, t);
    let size = 0.4 + 0.6 * ease(500, 1400, t);

    if (t >= strike) {
      const fall = smooth(strike, strike + 260, t);

      level *= 1 - fall;
      size *= 1 + fall * 0.5;
    }

    if (good && t >= strike + 700) {
      this.chestOf(this.places.merlin, named);
      level = smooth(strike + 700, strike + 1200, t);
      level *= 1 - smooth(strike + 2600, strike + 3300, t);
      size = 0.4 + 0.6 * ease(strike + 700, strike + 1200, t);
    }

    this.seal.visible = level > 0.01;
    this.sealMat.opacity = level * 0.9;
    this.beadMat.opacity = level;
    this.seal.position.copy(named);
    this.seal.quaternion.copy(camera.quaternion);
    this.seal.rotateZ(t * SEAL_TURN);
    this.seal.scale.setScalar(size);
    this.beads.visible = this.seal.visible;
  }

  private updateShield(t: number, strike: number, good: boolean): void {
    const level = good
      ? smooth(strike, strike + 150, t) *
        (1 - smooth(strike + 700, strike + 1400, t))
      : 0;
    const named = this.chestOf(this.places.named, this.spot);

    this.shield.visible = level > 0.01;
    this.shieldLevel.value = level;
    this.shieldPhase.value = t * 1e-3;
    this.shield.position.set(named.x, CHEST - 0.3, named.z);
    this.shield.scale.set(2.1, 2.6, 2.1);
    this.shield.scale.multiplyScalar(
      0.9 + 0.1 * smooth(strike, strike + 300, t),
    );
  }

  private updatePulses(t: number, strike: number): void {
    const named = this.places.named ?? this.origin.set(0, 0, 0);

    this.pulses.forEach((pulse, i) => {
      const k = (t - strike - i * PULSE_GAP) / PULSE_LIFE;
      const on = k > 0 && k < 1;

      pulse.mesh.visible = on;

      if (!on) {
        return;
      }

      pulse.mesh.position.set(named.x, 0.06, named.z);
      pulse.mesh.scale.setScalar(0.8 + 5.5 * (1 - (1 - k) ** 3));
      pulse.material.opacity = 0.85 * (1 - k) ** 2;
    });
  }

  private updateShards(t: number, strike: number, good: boolean): void {
    const shards = this.shards;

    if (!shards) {
      return;
    }

    const merlin = this.chestOf(
      good ? this.places.merlin : this.places.named,
      this.origin,
    );
    const burstAt = good ? strike + 1200 : strike + 20;
    const life = good ? 1800 : SHARD_LIFE;
    const sparksAt = strike + 1800;
    let shown = false;

    for (let i = 0; i < SHARDS; i++) {
      const shard = nth(this.shardPlan, i);
      const late = good && shard.late;
      const from = (late ? sparksAt : burstAt) + shard.delay;
      const s = t - from;
      const k = s / life;

      if (s <= 0 || k >= 1) {
        this.matrix.makeScale(0, 0, 0);
        shards.setMatrixAt(i, this.matrix);
        continue;
      }

      shown = true;
      const speed = shard.speed * (good ? 0.7 : 1);

      this.velocity.copy(shard.dir).multiplyScalar(speed);

      if (late) {
        this.spot.set(
          Math.cos(shard.spin) * 3.2,
          7 + shard.dir.y * 2,
          Math.sin(shard.spin) * 3.2,
        );
        this.velocity.y *= 0.35;
      } else {
        this.spot.copy(merlin);
      }

      this.spot.addScaledVector(this.velocity, s);
      this.spot.y += 0.5 * GRAVITY * s * s;
      this.velocity.y += GRAVITY * s;
      this.turn.setFromUnitVectors(UP, this.velocity.normalize());
      const fade = (1 - k) ** 1.5 * shard.size * (good ? 0.58 : 1);

      this.size.set(fade, fade * (good ? 1.66 : SHARD_STRETCH), fade);
      this.matrix.compose(this.spot, this.turn, this.size);
      shards.setMatrixAt(i, this.matrix);
    }

    shards.visible = shown;
    shards.instanceMatrix.needsUpdate = shown;
  }

  private updateSky(
    eclipse: number,
    dawn: number,
    camera: PerspectiveCamera,
  ): void {
    this.eclipse.visible = eclipse > 0.001;

    if (this.eclipse.visible) {
      const wobble = 1 + 0.02 * Math.sin(this.now * 3e-3);

      this.eclipse.lookAt(camera.position);
      this.eclipse.scale.setScalar(ECLIPSE_SCALE * eclipse + 0.001);
      this.eclipseRing.scale.setScalar(wobble);
      this.eclipseRingMat.opacity = eclipse;
      this.eclipseAura.material.opacity = 0.55 * eclipse;
    }

    this.dawn.visible = dawn > 0.001;
    this.dawn.material.opacity = 0.5 * dawn;
  }
}

function starGeometry(): ExtrudeGeometry {
  const shape = new Shape();
  const points = 8;

  for (let i = 0; i <= points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? 0.14 : 0.32;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;

    if (i === 0) {
      shape.moveTo(x, y);
    } else {
      shape.lineTo(x, y);
    }
  }

  const geometry = new ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 1,
  });

  geometry.center();

  return geometry;
}

function shieldMaterial(
  color: Color,
  level: IUniform<number>,
  phase: IUniform<number>,
): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uColor: { value: color }, uLevel: level, uPhase: phase },
    vertexShader: /* glsl */ `
      varying vec3 vNormal; varying vec3 vView; varying float vY;
      void main() {
        vec4 world = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-world.xyz);
        vY = position.y;
        gl_Position = projectionMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uLevel; uniform float uPhase;
      varying vec3 vNormal; varying vec3 vView; varying float vY;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.2);
        float bands = pow(max(0.0, cos(34.0 * vY - 8.0 * uPhase)), 16.0) * 0.35;
        gl_FragColor = vec4(uColor, (rim + bands * rim) * uLevel);
      }
    `,
  });
}

function smooth(from: number, to: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));

  return t * t * (3 - 2 * t);
}

function ease(from: number, to: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));

  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}
