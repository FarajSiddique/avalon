import { describe, expect, it } from "vitest";
import { renderCue } from "@/client/sound";
import type { GameView } from "@/shared/views";
import { endingView } from "./table-fixtures";
import { endingScript, type GameOverPhase } from "./timelines";

const MOST_OSCILLATORS = 72;

interface Span {
  start: number;
  stop: number;
}

function param() {
  return {
    value: 0,
    setValueAtTime: () => {},
    linearRampToValueAtTime: () => {},
    exponentialRampToValueAtTime: () => {},
    setTargetAtTime: () => {},
    setValueCurveAtTime: () => {},
    cancelScheduledValues: () => {},
  };
}

function node() {
  return {
    gain: param(),
    frequency: param(),
    detune: param(),
    Q: param(),
    pan: param(),
    playbackRate: param(),
    type: "",
    buffer: null,
    loop: false,
    connect: <T>(to: T) => to,
    disconnect: () => {},
    setPeriodicWave: () => {},
  };
}

function fakeContext(spans: Array<Span>) {
  const made = (): ReturnType<typeof node> & { context: unknown } => ({
    ...node(),
    context,
  });

  const source = () => {
    const span: Span = { start: 0, stop: Infinity };

    return {
      span,
      node: {
        ...made(),
        start: (at = 0) => {
          span.start = at;
        },
        stop: (at = 0) => {
          span.stop = at;
        },
      },
    };
  };

  const context = {
    sampleRate: 8000,
    currentTime: 0,
    createGain: made,
    createBiquadFilter: made,
    createStereoPanner: made,
    createConvolver: made,
    createPeriodicWave: () => ({}),
    createBufferSource: () => source().node,
    createBuffer: (channels: number, length: number) => {
      const data = Array.from(
        { length: channels },
        () => new Float32Array(length),
      );

      return { getChannelData: (channel = 0) => data[channel] ?? data[0] };
    },
    createOscillator: () => {
      const { span, node: oscillator } = source();

      spans.push(span);

      return oscillator;
    },
  };

  return context;
}

function peakOscillators(phase: GameOverPhase): number {
  const spans: Array<Span> = [];
  const context = fakeContext(spans);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a fake with only the nodes the cues create
  const audio = context as unknown as BaseAudioContext;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- the fake gain node stands in for the cue bus
  const out = context.createGain() as unknown as AudioNode;

  for (const { cue, at } of endingScript(phase).cues) {
    renderCue(audio, out, cue, at / 1000);
  }

  const edges = spans
    .flatMap((s) => [
      { at: s.start, step: 1 },
      { at: s.stop, step: -1 },
    ])
    .toSorted((a, b) => a.at - b.at || a.step - b.step);
  let alive = 0;
  let peak = 0;

  for (const edge of edges) {
    alive += edge.step;
    peak = Math.max(peak, alive);
  }

  return peak;
}

function phaseOf(view: GameView): GameOverPhase {
  if (view.phase.name !== "game_over") {
    throw new Error("Not game over");
  }

  return view.phase;
}

const hit = phaseOf(endingView("hit"));
const miss = phaseOf(endingView("miss"));
const short: GameOverPhase = {
  ...hit,
  reason: "three_quests_failed",
  assassinTargetId: null,
};

describe("the ending's sound", () => {
  it.each([
    ["Merlin found", hit],
    ["Merlin survives", miss],
    ["no naming", short],
  ])("keeps at most 72 oscillators alive at once when %s", (_name, phase) => {
    const peak = peakOscillators(phase);

    expect(peak).toBeGreaterThan(0);
    expect(peak).toBeLessThanOrEqual(MOST_OSCILLATORS);
  });
});
