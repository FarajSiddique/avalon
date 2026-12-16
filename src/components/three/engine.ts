import {
  NeutralToneMapping,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import {
  chooseTier,
  createTierProbe,
  readVerdict,
  saveVerdict,
  type Tier,
  type TierStorage,
} from "@/client/quality-tier";
import { gpuName, openSceneStats, statsRequested } from "@/client/scene-stats";
import { hasWebGL2 } from "@/client/webgl";
import { frameSeconds } from "./frame-clock";
import { isHtmlElement, at as nth, need } from "./guards";
import { readPalette } from "./palette";
import { endingPlaying } from "./types";
import type {
  ConceptScene,
  CreateConcept,
  Flight,
  FlightPath,
  Layout,
  Pointer,
  ShotMove,
  TablePlay,
  TablePlayer,
  TableShot,
} from "./types";

interface MountOptions {
  interactive: boolean;
  backdrop: boolean;
  onLost?: () => void;
  onRestored?: () => void;
  players?: ReadonlyArray<TablePlayer>;
  overlay?: HTMLElement | null;
  stage?: { blend: 0 | 1; onPhase?: (phase: StagePhase) => void };
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function sameRect(a: Rect | null, b: Rect | null): boolean {
  return (
    a === b ||
    (a !== null &&
      b !== null &&
      a.x === b.x &&
      a.y === b.y &&
      a.w === b.w &&
      a.h === b.h)
  );
}

function sameTarget(a: StageTarget, b: StageTarget): boolean {
  return (
    a.mode === b.mode &&
    a.path === b.path &&
    a.fade === b.fade &&
    a.animate === b.animate &&
    a.move === b.move &&
    a.shot === b.shot &&
    sameRect(a.focus, b.focus) &&
    sameRect(a.reveal, b.reveal)
  );
}

export type StagePhase = "hero" | "lobby" | "role" | "table" | "flying";

export type StageMode = "hero" | "lobby" | "role" | "table";

export interface StageTarget {
  mode: StageMode;
  path?: FlightPath;
  focus: Rect | null;
  reveal: Rect | null;
  fade: number;
  animate: boolean;
  move?: boolean;
  shot?: "portrait";
}

export interface Mounted {
  stop(): void;
  setPlayers(players: ReadonlyArray<TablePlayer>): void;
  setTarget(target: StageTarget): void;
  setPlay(play: TablePlay | null, move?: boolean): void;
  pickAt(clientX: number, clientY: number): string | null;
  setTagLayer(el: HTMLElement | null): void;
}

const OWNERS = new WeakMap<HTMLElement, object>();

const SHOT_SECONDS = 1.2;
const SHOT_SECONDS_FAR = 1.6;

const FLIGHT_SECONDS: Record<FlightPath, number> = {
  create: 3,
  join: 3.4,
  back: 1.9,
};

export async function mountStarTable(
  host: HTMLElement,
  options: MountOptions,
): Promise<Mounted | null> {
  const owner = {};

  OWNERS.set(host, owner);
  const marks = new Map<string, string | null>();

  const write = (key: string, value: string | null) => {
    if (value === null) {
      delete host.dataset[key];
    } else {
      host.dataset[key] = value;
    }
  };

  const mark = (key: string, value: string | null) => {
    marks.set(key, value);
    const current = OWNERS.get(host);

    if (current && current !== owner) {
      return;
    }

    if (!current) {
      OWNERS.set(host, owner);

      for (const [k, v] of marks) {
        write(k, v);
      }
    } else {
      write(key, value);
    }
  };

  const create: CreateConcept = await import("./scenes/star-table").then(
    (m) => m.createStarTable,
  );

  if (!hasWebGL2()) {
    return null;
  }

  let renderer: WebGLRenderer;

  try {
    renderer = new WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
  } catch {
    return null;
  }

  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  const canvas = renderer.domElement;

  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  // oxlint-disable-next-line unicorn/prefer-dom-node-append -- the Workers types merge a different `Element#append` (HTMLRewriter) over the DOM one, so `append(canvas)` does not typecheck
  host.appendChild(canvas);

  const themeEl = document.documentElement;
  const storage = localStore();
  const choice = chooseTier({
    search: window.location.search,
    width: window.innerWidth,
    height: window.innerHeight,
    verdict: readVerdict(storage),
    automated: navigator.webdriver,
  });
  let tier: Tier = choice.tier;
  const probe = choice.probe
    ? createTierProbe({ onVerdict: (verdict) => saveVerdict(storage, verdict) })
    : null;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const tempoOf = () => {
    const value = Number.parseFloat(
      getComputedStyle(themeEl).getPropertyValue("--ambient-tempo"),
    );

    return Number.isFinite(value) && value > 0 ? value : 1;
  };

  const displayFont =
    getComputedStyle(themeEl).getPropertyValue("--display-font").trim() ||
    undefined;
  let players: ReadonlyArray<TablePlayer> | null = options.players ?? null;
  let play: TablePlay | null = null;
  const wantStats = statsRequested(window.location.search);

  const build = () => {
    const stats = wantStats
      ? openSceneStats({
          info: renderer.info,
          gpu: gpuName(renderer.getContext()),
          tier,
          publish: (json) => mark("sceneStats", json),
        })
      : null;
    const concept: ConceptScene = create({
      renderer,
      palette: readPalette(themeEl),
      lite: tier !== "high",
      low: tier === "low",
      displayFont,
    });

    if (players) {
      concept.setPlayers?.(players);
    }

    return { stats, concept, post: tier === "low" ? null : compose(concept) };
  };

  const compose = (scene: ConceptScene) => {
    const composer = new EffectComposer(renderer);
    const bloom = new UnrealBloomPass(new Vector2(256, 256), 0, 0, 0);

    const output = new OutputPass();

    composer.addPass(new RenderPass(scene.scene, scene.camera));
    composer.addPass(bloom);
    composer.addPass(output);
    bloom.strength = scene.bloom.strength;
    bloom.radius = scene.bloom.radius;
    bloom.threshold = scene.bloom.threshold;

    return {
      composer,
      bloom,
      render: () => composer.render(),
      dispose: () => {
        composer.dispose();
        bloom.dispose();
        bloom.materialHighPassFilter.dispose();
        output.dispose();
      },
    };
  };

  let { stats, concept, post } = build();

  let layout: Layout = { width: 1, height: 1, aspect: 1, wide: false };
  const size = { width: 1, height: 1 };

  const stage = options.stage;
  let blend: number = stage?.blend ?? 0;
  let aim: StageTarget | null = null;
  let flight:
    | (Flight & {
        from: number;
        to: number;
        seconds: number;
        focusFrom: Rect;
        revealFrom: Rect;
        fadeFrom: number;
      })
    | null = null;
  const whole = (): Rect => ({ x: 0, y: 0, w: size.width, h: size.height });
  let focus: Rect = whole();
  let reveal: Rect = whole();
  let fade = 0;
  let phase: StagePhase | null = null;

  const report = (next: StagePhase) => {
    if (next === phase) {
      return;
    }

    phase = next;
    mark("stage", next);
    stage?.onPhase?.(next);
  };

  let shot: ShotMove = { to: null, progress: 1, id: 0 };
  let shotMove: {
    seconds: number;
    focusFrom: Rect;
    revealFrom: Rect;
    fadeFrom: number;
  } | null = null;
  let shotReady = false;

  const resolveShot = (): TableShot | null => {
    const mode = aim?.mode;

    if (mode === "lobby") {
      return aim?.shot ?? null;
    }

    if (mode !== "role" && mode !== "table") {
      return null;
    }

    return play?.shot ?? (mode === "role" ? "role" : "table");
  };

  const retarget = (move: boolean) => {
    if (!stage || !aim) {
      return;
    }

    const to = resolveShot();

    if (shotReady && to === shot.to) {
      return;
    }

    const animate =
      shotReady && move && !motion.matches && !flight && blend >= 1;

    shotReady = true;
    shot = { to, progress: animate ? 0 : 1, id: shot.id + 1 };
    mark("shot", to ?? "lobby");

    if (animate) {
      const far = phase === "lobby" || shot.to === "role";

      shotMove = {
        seconds: far ? SHOT_SECONDS_FAR : SHOT_SECONDS,
        focusFrom: { ...focus },
        revealFrom: { ...reveal },
        fadeFrom: fade,
      };
      mark("moving", "");

      if (aim.mode !== phase) {
        report("flying");
      }
    } else {
      shotMove = null;
      mark("moving", null);

      if (to && !motion.matches && concept.cut) {
        concept.cut();
      } else if (to) {
        concept.settle?.();
      }
    }
  };

  const frameInfo = () => ({
    blend: stage ? blend : undefined,
    flight: flight ? { path: flight.path, progress: flight.progress } : null,
    shot: stage ? { ...shot } : undefined,
  });

  const applyStage = (seconds: number, force = false) => {
    if (!stage) {
      return;
    }

    if (flight) {
      flight.progress = Math.min(1, flight.progress + seconds / flight.seconds);
    }

    const progress = flight?.progress ?? 1;
    const along = easeInOut(progress);
    const opening = easeInOut(Math.min(1, progress * 1.6));
    const toFocus = aim?.focus ?? whole();
    const toReveal = aim?.reveal ?? whole();
    const toFade = aim?.fade ?? 0;

    if (flight) {
      blend = flight.from + (flight.to - flight.from) * along;
      focus = mixRect(flight.focusFrom, toFocus, opening);
      reveal = mixRect(flight.revealFrom, toReveal, opening);
      fade = flight.fadeFrom + (toFade - flight.fadeFrom) * opening;

      if (flight.progress >= 1) {
        blend = flight.to;
        flight = null;
        report(blend >= 1 ? (aim?.mode ?? "lobby") : "hero");
      }
    } else if (shotMove) {
      shot.progress = Math.min(1, shot.progress + seconds / shotMove.seconds);
      const t = easeInOut(shot.progress);

      focus = mixRect(shotMove.focusFrom, toFocus, t);
      reveal = mixRect(shotMove.revealFrom, toReveal, t);
      fade = shotMove.fadeFrom + (toFade - shotMove.fadeFrom) * t;

      if (shot.progress >= 1) {
        shotMove = null;
        mark("moving", null);
        report(aim?.mode ?? "lobby");
      }
    } else {
      focus = toFocus;
      reveal = toReveal;
      fade = toFade;
    }

    const w = Math.max(1, focus.w);
    const h = Math.max(1, focus.h);
    const aspect = w / h;
    const next: Layout = {
      width: w,
      height: h,
      aspect,
      wide: options.backdrop && aspect > 1.25 && w >= 1024,
    };

    if (
      force ||
      next.width !== layout.width ||
      next.height !== layout.height ||
      next.wide !== layout.wide
    ) {
      layout = next;
      concept.resize(layout);
    }

    concept.camera.setViewOffset(
      w,
      h,
      -focus.x,
      -focus.y,
      size.width,
      size.height,
    );
    const style = host.style;

    style.setProperty("--reveal-x", `${reveal.x.toFixed(1)}px`);
    style.setProperty("--reveal-y", `${reveal.y.toFixed(1)}px`);
    style.setProperty("--reveal-w", `${reveal.w.toFixed(1)}px`);
    style.setProperty("--reveal-h", `${reveal.h.toFixed(1)}px`);
    style.setProperty("--reveal-fade", `${fade.toFixed(1)}px`);
  };

  const resize = () => {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, PIXEL_RATIO_CAP[tier]);

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    post?.composer.setPixelRatio(dpr);
    post?.composer.setSize(width, height);
    post?.bloom.resolution.set((width * dpr) / 2, (height * dpr) / 2);
    size.width = width;
    size.height = height;
    measureTags();

    if (stage) {
      applyStage(0, true);
    } else {
      const aspect = width / height;

      layout = {
        width,
        height,
        aspect,
        wide: options.backdrop && aspect > 1.25 && width >= 1024,
      };
      concept.resize(layout);
    }

    renderOnce();
  };

  const rebuild = () => {
    stats?.close();
    concept.dispose();
    post?.dispose();
    ({ stats, concept, post } = build());
    concept.setPlay?.(play);
    concept.settle?.();
    resize();

    if (motion.matches) {
      still();
    }
  };

  const target: Pointer = { x: 0, y: 0 };
  const pointer: Pointer = { x: 0, y: 0 };
  const coarse = window.matchMedia("(pointer: coarse)").matches;

  const onPointer = (event: PointerEvent) => {
    target.x = (event.clientX / window.innerWidth) * 2 - 1;
    target.y = 1 - (event.clientY / window.innerHeight) * 2;
  };

  if (options.interactive && !coarse) {
    window.addEventListener("pointermove", onPointer, { passive: true });
  }

  let time = 0;
  let last = performance.now();
  let frameId = 0;
  let running = false;
  let visible = true;
  let lost = false;

  const projected = new Vector3();
  const body = new Vector3();
  let tagLayer: HTMLElement | null = options.overlay ?? null;
  const tagOffset = { x: 0, y: 0 };
  const tagStates = new Map<
    string,
    { shown: Offset; speed: Offset; target: Offset }
  >();
  let tagOrder: Array<string> = [];
  let tagClock = 0;

  const measureTags = () => {
    if (!tagLayer || tagLayer === options.overlay) {
      tagOffset.x = tagOffset.y = 0;

      return;
    }

    const a = host.getBoundingClientRect();
    const b = tagLayer.getBoundingClientRect();

    tagOffset.x = a.left - b.left;
    tagOffset.y = a.top - b.top;
  };

  const layerObserver = new ResizeObserver(() => {
    measureTags();

    if (!running) {
      placeTags();
    }
  });

  const hide = (el: HTMLElement) => {
    el.style.opacity = "0";
    el.style.visibility = "hidden";

    if (el.dataset.tag) {
      tagStates.delete(el.dataset.tag);
    }
  };

  const placeTags = () => {
    const overlay = tagLayer;

    if (!overlay || !concept.anchors) {
      return;
    }

    const now = performance.now();
    const dt = tagClock ? Math.min(0.1, (now - tagClock) / 1000) : 0;

    tagClock = now;
    const snap = motion.matches || !running;
    const anchors = concept.anchors();
    const tags = new Map<string, TagSpot & { el: HTMLElement }>();
    const box = stage ? focus : whole();

    for (const child of overlay.children) {
      if (!isHtmlElement(child)) {
        continue;
      }

      const el = child;
      const id = el.dataset.tag;
      const at = id ? anchors.get(id) : undefined;

      if (!id || !at) {
        hide(el);
        continue;
      }

      projected.copy(at).project(concept.camera);
      const hx = ((projected.x + 1) / 2) * size.width;
      const hy = ((1 - projected.y) / 2) * size.height;

      body.copy(at);
      body.y -= 2.4;
      body.project(concept.camera);
      const bx = ((body.x + 1) / 2) * size.width;
      const by = ((1 - body.y) / 2) * size.height;

      if (
        projected.z >= 1 ||
        (stage &&
          (hx < box.x ||
            hx > box.x + box.w ||
            hy > box.y + box.h ||
            bx < box.x ||
            bx > box.x + box.w ||
            by < box.y ||
            by > box.y + box.h))
      ) {
        hide(el);
        continue;
      }

      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const left = stage ? box.x + w / 2 + 4 : -Infinity;
      const right = stage ? box.x + box.w - w / 2 - 4 : Infinity;
      const highest = stage ? box.y + h + 4 : h + 4;

      tags.set(id, {
        el,
        hx,
        hy,
        w,
        h,
        left,
        right: Math.max(left, right),
        highest,
        lowest: stage ? box.y + box.h : size.height,
        x: Math.min(Math.max(hx, left), Math.max(left, right)),
        natural: Math.max(hy, highest),
      });
    }

    tagOrder = tagOrder.filter((id) => tags.has(id));

    for (const id of tags.keys()) {
      if (!tagOrder.includes(id)) {
        tagOrder.push(id);
      }
    }

    for (let i = 1; i < tagOrder.length; i++) {
      for (let j = i; j > 0; j--) {
        const a = nth(tagOrder, j);
        const b = nth(tagOrder, j - 1);

        if (
          need(tags, a, "overlay tag").natural <=
          need(tags, b, "overlay tag").natural + TAG_REORDER_PX
        ) {
          break;
        }

        tagOrder[j - 1] = a;
        tagOrder[j] = b;
      }
    }

    const arrived = stage ? Math.min(1, Math.max(0, (blend - 0.7) / 0.3)) : 1;
    const tagOpacity = arrived.toFixed(2);
    const placed: Array<Box> = [];

    for (const id of tagOrder) {
      const tag = need(tags, id, "overlay tag");
      const state = tagStates.get(id);
      const target = tagSpot(tag, placed, state?.target);
      const x = tag.x + target.x;
      const bottom = tag.natural - target.y;

      placed.push({
        left: x - tag.w / 2,
        right: x + tag.w / 2,
        top: bottom - tag.h,
        bottom,
      });
      const shown = { ...target };
      const speed = { x: 0, y: 0 };

      if (state && !snap && dt > 0) {
        const decay = Math.exp(-TAG_SPRING * dt);

        for (const k of ["x", "y"] as const) {
          const off = state.shown[k] - target[k];
          const drive = state.speed[k] + TAG_SPRING * off;

          shown[k] = target[k] + (off + drive * dt) * decay;
          speed[k] = (state.speed[k] - TAG_SPRING * drive * dt) * decay;
        }
      }

      tagStates.set(id, { shown, speed, target });
      const style = tag.el.style;
      const left = tag.x + shown.x;
      const top = tag.natural - shown.y;
      const stem = tag.hy - top;
      const reach = tag.hx - left;

      if (stem > TAG_STEM_PX && Math.abs(reach) < tag.w / 2 - 8) {
        style.setProperty("--tag-stem", `${stem.toFixed(1)}px`);
        style.setProperty("--tag-stem-x", `${reach.toFixed(1)}px`);
        style.setProperty(
          "--tag-stem-opacity",
          Math.min(1, (stem - TAG_STEM_PX) / TAG_STEM_PX).toFixed(2),
        );
      } else {
        style.setProperty("--tag-stem-opacity", "0");
      }

      style.zIndex = String(100 - Math.min(99, Math.round(stem / 4)));
      const tx = left + tagOffset.x;
      const ty = top + tagOffset.y;

      style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) translate(-50%, -100%)`;
      style.opacity = tagOpacity;
      style.visibility = "";
    }

    mark("seated", String(concept.seated?.() ?? 0));
  };

  const draw = () => {
    if (post) {
      post.render();
    } else {
      renderer.render(concept.scene, concept.camera);
    }
  };

  const renderOnce = (interval: number | null = null) => {
    if (lost) {
      return;
    }

    if (stats) {
      stats.render(draw, renderer.getPixelRatio(), interval);
    } else {
      draw();
    }

    placeTags();
  };

  const tick = (now: number) => {
    frameId = requestAnimationFrame(tick);
    const elapsed = frameSeconds(now, last);
    const dt = Math.min(0.05, elapsed);

    last = now;
    applyStage(Math.min(0.25, elapsed));
    time += dt / tempoOf();

    if (options.interactive && coarse) {
      target.x = Math.sin(time * 0.13) * 0.6;
      target.y = Math.sin(time * 0.21) * 0.3;
    }

    const ease = 1 - Math.exp(-dt * 2.5);

    pointer.x += (target.x - pointer.x) * ease;
    pointer.y += (target.y - pointer.y) * ease;
    concept.update({ time, dt, pointer, ...frameInfo() });
    renderOnce(elapsed * 1000);
    const step = probe?.frame(elapsed * 1000, endingPlaying(play));

    if (step) {
      tier = step;
      rebuild();
    }
  };

  const still = () => {
    if (lost) {
      return;
    }

    const steps = 40;

    for (let i = 0; i < steps; i++) {
      concept.update({
        time: concept.posterTime - (steps - i) / 30,
        dt: 1 / 30,
        pointer: { x: 0, y: 0 },
        ...frameInfo(),
      });
    }

    concept.settle?.();
    concept.update({
      time: concept.posterTime,
      dt: 1 / 30,
      pointer: { x: 0, y: 0 },
      ...frameInfo(),
    });
    renderOnce();
  };

  const sync = () => {
    const shouldRun = visible && !document.hidden && !motion.matches && !lost;

    if (shouldRun && !running) {
      running = true;
      last = performance.now();
      frameId = requestAnimationFrame(tick);
    } else if (!shouldRun && running) {
      running = false;
      cancelAnimationFrame(frameId);
    }

    if (motion.matches) {
      still();
    }
  };

  const resizeObserver = new ResizeObserver(resize);

  resizeObserver.observe(host);
  const intersection = new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
    sync();
  });

  intersection.observe(host);
  document.addEventListener("visibilitychange", sync);
  motion.addEventListener("change", sync);

  const onLost = (event: Event) => {
    event.preventDefault();
    lost = true;
    running = false;
    cancelAnimationFrame(frameId);
    options.onLost?.();
  };

  const onRestored = () => {
    lost = false;
    rebuild();
    sync();
    options.onRestored?.();
  };

  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);

  resize();

  if (motion.matches) {
    still();
  }

  sync();

  const setPlayers = (next: ReadonlyArray<TablePlayer>) => {
    players = next;
    concept.setPlayers?.(next);

    if (running) {
      return;
    }

    if (motion.matches) {
      concept.settle?.();
    }

    concept.update({ time, dt: 0, pointer, ...frameInfo() });
    renderOnce();
  };

  const setTarget = (next: StageTarget) => {
    if (!stage || (aim && sameTarget(aim, next))) {
      return;
    }

    const was = aim?.mode ?? (blend >= 0.5 ? "lobby" : "hero");

    aim = next;
    const to = next.mode === "hero" ? 0 : 1;
    const wasTo = was === "hero" ? 0 : 1;
    let settled = false;

    if (to !== wasTo || (!flight && blend !== to)) {
      if (next.animate && !motion.matches) {
        const path = next.path ?? (to === 1 ? "create" : "back");

        flight = {
          path,
          progress: 0,
          from: blend,
          to,
          seconds: FLIGHT_SECONDS[path] * Math.max(0.4, Math.abs(to - blend)),
          focusFrom: { ...focus },
          revealFrom: { ...reveal },
          fadeFrom: fade,
        };
        mark("flight", path);
        report("flying");
      } else {
        flight = null;
        blend = to;
        settled = true;
      }
    } else if (flight && next.path) {
      flight.path = next.path;
    } else if (!flight && next.mode !== was) {
      settled = true;
    }

    retarget(
      (next.mode === "lobby" && was === "lobby") || (next.move ?? false),
    );

    if (settled) {
      report(shotMove ? "flying" : next.mode);
    }

    measureTags();
    applyStage(0);

    if (running) {
      return;
    }

    if (motion.matches) {
      still();
    } else {
      renderOnce();
    }
  };

  const stop = () => {
    if (OWNERS.get(host) === owner) {
      OWNERS.delete(host);
    }

    running = false;
    cancelAnimationFrame(frameId);
    resizeObserver.disconnect();
    layerObserver.disconnect();
    intersection.disconnect();
    document.removeEventListener("visibilitychange", sync);
    motion.removeEventListener("change", sync);
    window.removeEventListener("pointermove", onPointer);
    canvas.removeEventListener("webglcontextlost", onLost);
    canvas.removeEventListener("webglcontextrestored", onRestored);
    stats?.close();
    concept.dispose();
    post?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };

  const setPlay = (next: TablePlay | null, move = false) => {
    play = next;
    concept.setPlay?.(next);
    retarget(move);

    if (running) {
      return;
    }

    if (motion.matches) {
      still();
    } else {
      concept.update({ time, dt: 0, pointer, ...frameInfo() });
      renderOnce();
    }
  };

  const pickAt = (clientX: number, clientY: number): string | null => {
    const box = host.getBoundingClientRect();

    if (!box.width || !box.height) {
      return null;
    }

    const x = ((clientX - box.left) / box.width) * 2 - 1;
    const y = -(((clientY - box.top) / box.height) * 2 - 1);

    return concept.pick?.(x, y) ?? null;
  };

  const setTagLayer = (el: HTMLElement | null) => {
    if (tagLayer && tagLayer !== options.overlay) {
      layerObserver.unobserve(tagLayer);
    }

    tagLayer = el ?? options.overlay ?? null;

    if (el) {
      layerObserver.observe(el);
    }

    measureTags();

    if (!running) {
      placeTags();
    }
  };

  if (stage) {
    report(blend >= 1 ? "lobby" : "hero");
  }

  return { stop, setPlayers, setTarget, setPlay, pickAt, setTagLayer };
}

const PIXEL_RATIO_CAP: Record<Tier, number> = {
  high: 1.75,
  standard: 1.5,
  low: 1,
};

function localStore(): TierStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function mixRect(a: Rect, b: Rect, t: number): Rect {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    w: a.w + (b.w - a.w) * t,
    h: a.h + (b.h - a.h) * t,
  };
}

const TAG_REORDER_PX = 10;
const TAG_SPRING = 16;
const TAG_STEM_PX = 12;
const TAG_PAD = { x: 4, y: 3 };
const TAG_STAY_PX = 18;

interface Offset {
  x: number;
  y: number;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface TagSpot {
  hx: number;
  hy: number;
  w: number;
  h: number;
  left: number;
  right: number;
  highest: number;
  lowest: number;
  x: number;
  natural: number;
}

function tagSpot(
  tag: TagSpot,
  placed: ReadonlyArray<Box>,
  previous: Offset | undefined,
): Offset {
  const free = (cx: number, bottom: number, slack = 0) =>
    !placed.some(
      (b) =>
        cx - tag.w / 2 < b.right + TAG_PAD.x - slack &&
        cx + tag.w / 2 > b.left - TAG_PAD.x + slack &&
        bottom - tag.h < b.bottom + TAG_PAD.y - slack &&
        bottom > b.top - TAG_PAD.y + slack,
    );
  const inside = (cx: number, bottom: number, lowest: number, slack = 0.5) =>
    cx >= tag.left - slack &&
    cx <= tag.right + slack &&
    bottom >= tag.highest - slack &&
    bottom <= lowest + slack;
  const was = previous
    ? { x: tag.x + previous.x, bottom: tag.natural - previous.y }
    : null;

  const cost = (cx: number, bottom: number) => {
    const up = tag.natural - bottom;
    const away = was ? Math.hypot(cx - was.x, bottom - was.bottom) * 0.25 : 0;

    return Math.abs(cx - tag.x) * 1.5 + (up >= 0 ? up : -up * 2) + away;
  };

  const xs = [tag.x, tag.left, tag.right];
  const bottoms = [tag.natural];

  for (const b of placed) {
    xs.push(b.left - TAG_PAD.x - tag.w / 2, b.right + TAG_PAD.x + tag.w / 2);
    bottoms.push(b.top - TAG_PAD.y, b.bottom + TAG_PAD.y + tag.h);
  }

  const best = (lowest: number) => {
    let spot: { x: number; bottom: number; cost: number } | null = null;

    for (const cx of xs) {
      for (const bottom of bottoms) {
        if (!inside(cx, bottom, lowest)) {
          continue;
        }

        const c = cost(cx, bottom);

        if ((!spot || c < spot.cost) && free(cx, bottom, 0.5)) {
          spot = { x: cx, bottom, cost: c };
        }
      }
    }

    return spot;
  };

  const spot = best(tag.lowest) ?? best(Infinity);

  if (!spot) {
    return { x: 0, y: 0 };
  }

  if (
    previous &&
    was &&
    inside(was.x, was.bottom, Math.max(tag.lowest, spot.bottom), 2) &&
    cost(was.x, was.bottom) <= spot.cost + TAG_STAY_PX &&
    free(was.x, was.bottom, 1.5)
  ) {
    return previous;
  }

  return { x: spot.x - tag.x, y: tag.natural - spot.bottom };
}
