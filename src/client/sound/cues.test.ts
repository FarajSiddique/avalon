import { describe, expect, it } from "vitest";
import { AMBIENCE_FADE_IN, startAmbience } from "./ambience";
import {
  CUE_NAMES,
  CUES,
  opensStudy,
  renderCue,
  roleStars,
  type CueName,
} from "./cues";
import { createMasterChain } from "./master";

type Event = { kind: string; value: number; time: number };

function finite(...values: ReadonlyArray<number>): void {
  if (!values.every(Number.isFinite)) {
    throw new TypeError(`non-finite value in ${values.join(", ")}`);
  }
}

class FakeParam {
  events: Array<Event> = [];

  constructor(public value = 1) {}

  setValueAtTime(value: number, time: number): this {
    finite(value, time);
    this.events.push({ kind: "set", value, time });

    return this;
  }

  linearRampToValueAtTime(value: number, time: number): this {
    finite(value, time);
    this.events.push({ kind: "linear", value, time });

    return this;
  }

  exponentialRampToValueAtTime(value: number, time: number): this {
    finite(value, time);

    if (value <= 0) {
      throw new RangeError("exponential ramp to a value that is not positive");
    }

    this.events.push({ kind: "exponential", value, time });

    return this;
  }

  setTargetAtTime(value: number, time: number, constant: number): this {
    finite(value, time, constant);
    this.events.push({ kind: "target", value, time });

    return this;
  }

  setValueCurveAtTime(
    values: Float32Array,
    time: number,
    duration: number,
  ): this {
    finite(time, duration, ...values);
    this.events.push({ kind: "curve", value: values.at(-1) ?? 0, time });

    return this;
  }

  cancelScheduledValues(time: number): this {
    this.events = this.events.filter((event) => event.time < time);

    return this;
  }
}

class FakeNode {
  readonly outputs = new Set<FakeNode | FakeParam>();
  readonly gain = new FakeParam();
  readonly frequency = new FakeParam(440);
  readonly detune = new FakeParam(0);
  readonly Q = new FakeParam(1);
  readonly pan = new FakeParam(0);
  readonly offset = new FakeParam(1);
  readonly threshold = new FakeParam();
  readonly knee = new FakeParam();
  readonly ratio = new FakeParam();
  readonly attack = new FakeParam();
  readonly release = new FakeParam();
  type = "";
  buffer: object | null = null;
  loop = false;
  started: number | null = null;
  stopped: number | null = null;
  onended: (() => void) | null = null;

  constructor(
    readonly context: FakeContext,
    readonly kind: string,
  ) {}

  connect<T extends FakeNode | FakeParam>(target: T): T {
    this.outputs.add(target);

    return target;
  }

  disconnect(): void {
    this.outputs.clear();
  }

  setPeriodicWave(): void {}

  start(time = 0): void {
    finite(time);

    if (this.started !== null) {
      throw new Error("started twice");
    }

    this.started = time;
  }

  stop(time = 0): void {
    finite(time);
    this.stopped = time;
  }
}

class FakeContext {
  currentTime = 0;
  readonly sampleRate = 8000;
  readonly nodes: Array<FakeNode> = [];
  readonly destination = this.node("destination");

  node(kind: string): FakeNode {
    const created = new FakeNode(this, kind);

    this.nodes.push(created);

    return created;
  }

  sources(): Array<FakeNode> {
    return this.nodes.filter((node) => node.started !== null);
  }

  createGain = () => this.node("gain");
  createOscillator = () => this.node("oscillator");
  createBufferSource = () => this.node("buffer");
  createConstantSource = () => this.node("constant");
  createBiquadFilter = () => this.node("filter");
  createStereoPanner = () => this.node("panner");
  createConvolver = () => this.node("convolver");
  createDynamicsCompressor = () => this.node("compressor");
  createPeriodicWave = () => ({});
  createBuffer = (channels: number, length: number) => {
    const data = Array.from(
      { length: channels },
      () => new Float32Array(length),
    );

    return { length, getChannelData: (channel: number) => data[channel] };
  };
}

function web(context: FakeContext): BaseAudioContext {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a recording stand-in for Web Audio, which Node lacks
  return context as unknown as BaseAudioContext;
}

function audio() {
  const context = new FakeContext();
  const out = createMasterChain(web(context));

  return { context, out };
}

function render(cue: CueName, index = 0, at = 1) {
  const { context, out } = audio();

  renderCue(web(context), out, cue, at, index);

  return context.sources().map(({ kind, started, stopped, frequency }) => ({
    kind,
    started: started ?? 0,
    stopped: stopped ?? Infinity,
    frequency: frequency.events[0]?.value ?? frequency.value,
  }));
}

function starts(cue: CueName): Set<number> {
  return new Set(render(cue, 0, 0).map(({ started }) => started));
}

function onsets(cue: CueName, index: number, settled: boolean): number {
  const { context, out } = audio();

  renderCue(web(context), out, cue, 1, index, settled);

  return context.nodes.filter((node) =>
    node.gain.events.some(({ kind }) => kind === "curve"),
  ).length;
}

function rippleTop(index: number): number {
  return Math.max(...render("join", index).map(({ frequency }) => frequency));
}

function begin() {
  const { context, out } = audio();
  const before = context.nodes.length;
  const handle = startAmbience(web(context), out, 0);
  const bus = context.nodes[before];
  const markers = () =>
    context.nodes.filter((node) => node.kind === "constant");

  if (!bus) {
    throw new Error("no ambience bus");
  }

  return { context, handle, bus, markers };
}

const CHOSEN: ReadonlyArray<CueName> = [
  "good-wins",
  "evil-wins",
  "join",
  "ready",
  "unready",
  "all-ready",
  "start",
  "clouds-part",
  "constellation",
  "constellation-merlin",
  "constellation-percival",
  "constellation-evil",
  "clouds-close",
  "confirm",
  "crown",
  "pick",
  "unpick",
  "team-complete",
  "propose",
  "vote-lock",
  "vote-in",
  "approved",
  "rejected",
  "deal",
  "card-play",
  "card-in",
  "quest-success",
  "quest-fail",
  "lady-pass",
  "assassin-aim",
  "assassin-strike",
  "sound-on",
  "toggle-on",
  "toggle-off",
  "away",
  "back",
  "reconnected",
  "copy",
  "tap",
];

describe("cues", () => {
  it("has a cue for every approved moment", () => {
    expect(CUE_NAMES).toEqual(expect.arrayContaining([...CHOSEN]));
  });

  it.each(CUE_NAMES)("%s sounds inside its own length", (cue) => {
    for (let index = 0; index < 5; index += 1) {
      const voices = render(cue, index);

      expect(voices.length).toBeGreaterThan(0);

      for (const voice of voices) {
        expect(voice.started).toBeGreaterThanOrEqual(1);
        expect(voice.stopped).toBeLessThanOrEqual(1 + CUES[cue].length + 0.05);
      }
    }
  });

  it.each(CUE_NAMES)("%s is the same every time it plays", (cue) => {
    expect(render(cue, 2)).toEqual(render(cue, 2));
  });

  it("lands the strike at 420ms and the endings' verdicts at 1.2s and 1.3s", () => {
    expect(starts("assassin-strike")).toContain(0.42);
    expect(starts("good-wins")).toContain(1.2);
    expect(starts("evil-wins")).toContain(1.3);
  });

  it("gives each new seat its own ripple, rising over three seats", () => {
    expect(rippleTop(1)).toBeGreaterThan(rippleTop(0));
    expect(rippleTop(2)).toBeGreaterThan(rippleTop(1));
    expect(render("join", 3)).toEqual(render("join", 0));
  });

  it("gives a settled output the soft opening every study began with", () => {
    expect(onsets("assassin-strike", 0, true)).toBe(1);
    expect(onsets("assassin-strike", 0, false)).toBe(0);
    expect(onsets("join", 1, true)).toBe(0);
    expect(onsets("approved", 0, true)).toBe(0);
    expect(opensStudy("copy", 0)).toBe(false);
    expect(opensStudy("pick", 0)).toBe(true);
  });

  it("opens the role card with Merlin's, Percival's or Evil's own stars and the Star harp for the rest of Good", () => {
    expect(roleStars("merlin")).toBe("constellation-merlin");
    expect(roleStars("percival")).toBe("constellation-percival");
    expect(roleStars("servant")).toBe("constellation");

    for (const role of [
      "assassin",
      "minion",
      "mordred",
      "morgana",
      "oberon",
    ] as const) {
      expect(roleStars(role)).toBe("constellation-evil");
    }
  });

  it("plays the same vote lock and card for either choice", () => {
    expect(render("vote-lock", 0)).toEqual(render("vote-lock", 1));
    expect(render("card-play", 0)).toEqual(render("card-play", 1));
  });
});

describe("startAmbience", () => {
  it("fades in and schedules the next phrase before the first one ends", () => {
    const { context, bus, markers } = begin();
    const [first] = markers();

    expect(bus.gain.events).toContainEqual({
      kind: "linear",
      value: expect.any(Number),
      time: AMBIENCE_FADE_IN,
    });
    expect(first?.outputs.has(bus)).toBe(true);

    const phrase = first?.stopped ?? 0;
    const voices = context.sources().length;

    context.currentTime = phrase;
    first?.onended?.();

    const next = context.sources().slice(voices);

    expect(next.length).toBeGreaterThan(100);
    expect(
      Math.min(...next.map(({ started }) => started ?? 0)),
    ).toBeGreaterThanOrEqual(phrase + 2);
    expect(markers().map(({ started }) => started)).toEqual([0, phrase + 2]);
  });

  it("varies each phrase", () => {
    const { context, markers } = begin();
    const first = context.sources().map(({ started }) => started ?? 0);
    const marker = markers()[0];

    context.currentTime = marker?.stopped ?? 0;
    marker?.onended?.();
    const offset = (marker?.stopped ?? 0) + 2;
    const second = context
      .sources()
      .slice(first.length)
      .map(({ started }) => (started ?? 0) - offset);

    expect(second.slice(0, 40)).not.toEqual(first.slice(0, 40));
  });

  it("fades out on stop and schedules nothing after it", () => {
    const { context, handle, bus, markers } = begin();

    context.currentTime = 5;
    handle.stop(0.08);
    const voices = context.sources().length;

    markers()[0]?.onended?.();

    expect(context.sources()).toHaveLength(voices);
    expect(bus.gain.events.at(-1)).toEqual({
      kind: "linear",
      value: 0,
      time: 5.08,
    });
    expect(bus.outputs.size).toBe(0);
  });
});
