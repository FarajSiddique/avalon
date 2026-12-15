import { seeded } from "./room";
import { frequency } from "./scale";

type Shape = "strike" | "swell";
type Mode = readonly [ratio: number, weight: number, duration: number];

const HARMONICS = {
  horn: [0, 0.84, 0.94, 0.66, 0.43, 0.27, 0.16, 0.085, 0.046, 0.04, 0.02],
  viol: [0, 1, 0.6, 0.42, 0.14, 0.25, 0.18, 0.06, 0.08, 0.024, 0.02, 0.05],
  choir: [0, 1, 0.63, 0.31, 0.4, 0.12, 0.05, 0.03, 0.015],
};

type Voice = keyof typeof HARMONICS;
const waves = new WeakMap<
  BaseAudioContext,
  Partial<Record<Voice, PeriodicWave>>
>();
const noise = new WeakMap<BaseAudioContext, AudioBuffer>();

function wave(context: BaseAudioContext, kind: Voice): PeriodicWave {
  const cache = waves.get(context) ?? {};
  const harmonics = HARMONICS[kind];

  cache[kind] ??= context.createPeriodicWave(
    new Float32Array(harmonics.length),
    new Float32Array(harmonics),
  );
  waves.set(context, cache);

  return cache[kind];
}

function noiseBuffer(context: BaseAudioContext): AudioBuffer {
  const cached = noise.get(context);

  if (cached) {
    return cached;
  }

  const buffer = context.createBuffer(
    1,
    context.sampleRate * 3,
    context.sampleRate,
  );
  const data = buffer.getChannelData(0);
  const random = seeded(8484);

  for (let i = 0; i < data.length; i += 1) {
    data[i] = random() * 2 - 1;
  }

  noise.set(context, buffer);

  return buffer;
}

export type Instruments = ReturnType<typeof instruments>;

export function instruments(out: AudioNode, at: number, seed: number) {
  const context = out.context;
  const random = seeded(seed);

  function envelope(
    time: number,
    length: number,
    level: number,
    attack: number,
    pan: number,
    shape: Shape,
  ) {
    const gain = context.createGain();
    const start = at + time;
    const end = start + length;
    const peak = start + attack;

    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, peak);

    if (shape === "strike") {
      gain.gain.exponentialRampToValueAtTime(
        level * 0.22,
        peak + (length - attack) * 0.23,
      );
      gain.gain.exponentialRampToValueAtTime(level * 0.001, end);
    } else {
      gain.gain.linearRampToValueAtTime(
        level * 0.78,
        peak + (length - attack) * 0.28,
      );
      gain.gain.linearRampToValueAtTime(0, end);
    }

    if (pan) {
      const panner = context.createStereoPanner();

      panner.pan.value = pan;
      gain.connect(panner).connect(out);
    } else {
      gain.connect(out);
    }

    return gain;
  }

  function air(
    time: number,
    length: number,
    from: number,
    to: number,
    level: number,
    attack = 0.008,
    q = 0.76,
    pan = 0,
    shape: Shape = "strike",
  ) {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const start = at + time;

    source.buffer = noiseBuffer(context);
    source.loop = true;
    filter.type = "bandpass";
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + length);
    source
      .connect(filter)
      .connect(envelope(time, length, level, attack, pan, shape));
    source.start(start, random() * 2.9);
    source.stop(start + length);
  }

  function partial(
    time: number,
    hz: number,
    length: number,
    level: number,
    attack = 0.003,
    pan = 0,
    bend = 1,
    shape: Shape = "strike",
  ) {
    const source = context.createOscillator();
    const start = at + time;

    source.frequency.setValueAtTime(hz * bend, start);

    if (bend !== 1) {
      source.frequency.exponentialRampToValueAtTime(
        hz,
        start + Math.min(length * 0.45, 0.092),
      );
    }

    source.connect(envelope(time, length, level, attack, pan, shape));
    source.start(start);
    source.stop(start + length + 0.003);
  }

  function modes(
    time: number,
    hz: number,
    length: number,
    level: number,
    parts: ReadonlyArray<Mode>,
    pan: number,
    bend = 1,
    attack = 0.0025,
  ) {
    for (const [ratio, weight, duration] of parts) {
      partial(
        time,
        hz * ratio,
        length * duration,
        level * weight,
        attack,
        pan,
        bend,
      );
    }
  }

  function wood(time: number, hz: number, level: number, pan = 0) {
    air(time, 0.07, 2300, 650, level * 0.74, 0.001, 0.75, pan);
    modes(
      time,
      hz,
      0.16,
      level,
      [
        [1, 1, 1],
        [1.54, 0.6, 0.68],
        [2.71, 0.36, 0.51],
        [4.27, 0.21, 0.32],
      ],
      pan,
      1.037,
    );
  }

  function block(
    time: number,
    hz: number,
    level: number,
    length = 0.22,
    pan = 0,
  ) {
    modes(
      time,
      hz,
      length,
      level,
      [
        [1, 0.77, 1],
        [1.039, 0.25, 0.87],
        [2.89, 0.41, 0.48],
        [5.75, 0.13, 0.21],
      ],
      pan,
      1.015,
      0.002,
    );
    air(time, 0.069, 1840, 418, level * 0.8, 0.002, 0.56, pan);
  }

  function drum(
    time: number,
    hz: number,
    level: number,
    length = 0.85,
    pan = 0,
  ) {
    modes(
      time,
      hz,
      length,
      level,
      [
        [1, 1, 1],
        [1.59, 0.52, 0.74],
        [2.13, 0.32, 0.54],
        [3.48, 0.16, 0.36],
        [4.11, 0.11, 0.23],
      ],
      pan,
      1.22,
    );
    air(time, 0.18, 1400, 220, level * 0.81, 0.003, 0.62, pan);
    air(time, length * 0.6, 440, 140, level * 0.56, 0.008, 1.4, pan);
  }

  function lute(
    time: number,
    note: number,
    length: number,
    level: number,
    pan = 0,
  ) {
    const hz = frequency(note);

    modes(
      time,
      hz,
      length,
      level,
      [
        [1, 0.75, 1],
        [2.003, 0.39, 0.62],
        [3.006, 0.27, 0.48],
        [4.012, 0.12, 0.29],
        [5.017, 0.08, 0.23],
        [6.032, 0.04, 0.16],
      ],
      pan,
      1.006,
    );
    partial(
      time + 0.006,
      hz * 0.997,
      length * 0.85,
      level * 0.29,
      0.005,
      pan - 0.045,
    );
    air(time, 0.082, 3200, 1450, level * 0.34, 0.002, 1.25, pan);
  }

  function harp(
    time: number,
    note: number,
    length: number,
    level: number,
    pan: number,
  ) {
    const hz = frequency(note);

    modes(
      time,
      hz,
      length,
      level,
      [
        [1, 0.66, 1],
        [1.998, 0.25, 0.82],
        [3.002, 0.33, 0.44],
        [4.007, 0.07, 0.32],
        [5.009, 0.135, 0.38],
        [6.013, 0.05, 0.26],
      ],
      pan,
      1.003,
      0.004,
    );
    partial(
      time + 0.009,
      hz * 1.004,
      length * 0.84,
      level * 0.31,
      0.003,
      -pan * 0.5,
    );
    partial(time + 0.019, hz * 0.5, length * 0.6, level * 0.19, 0.01, pan);
    air(time, 0.052, 2100, 600, level * 0.39, 0.002, 0.8, pan);
  }

  function bell(
    time: number,
    note: number,
    length: number,
    level: number,
    pan = 0,
  ) {
    modes(
      time,
      frequency(note),
      length,
      level,
      [
        [0.5, 0.36, 0.83],
        [1, 0.77, 1],
        [1.004, 0.26, 0.9],
        [1.195, 0.19, 0.51],
        [1.496, 0.19, 0.42],
        [2.01, 0.31, 0.57],
        [2.71, 0.14, 0.22],
        [3.89, 0.08, 0.13],
      ],
      pan,
    );
  }

  function glass(
    time: number,
    note: number,
    length: number,
    level: number,
    pan = 0,
  ) {
    modes(
      time,
      frequency(note),
      length,
      level,
      [
        [1, 0.88, 1],
        [1.002, 0.12, 0.96],
        [2.02, 0.19, 0.36],
        [2.69, 0.13, 0.27],
        [4.04, 0.06, 0.15],
      ],
      pan,
    );
    partial(
      time + 0.045,
      frequency(note + 12),
      length * 0.69,
      level * 0.15,
      0.12,
      pan,
      0.999,
      "swell",
    );
  }

  function drop(time: number, note: number, level: number, pan = 0) {
    partial(time, frequency(note), 0.155, level, 0.005, pan, 0.63);
    partial(
      time + 0.007,
      frequency(note + 12),
      0.082,
      level * 0.43,
      0.003,
      pan,
      0.78,
    );
    air(time, 0.105, 2800, 830, level * 0.57, 0.006, 1.25, pan);
  }

  function sing(
    kind: Voice,
    time: number,
    note: number,
    length: number,
    level: number,
    pan = 0,
    attack = 0.12,
    drift = 0,
  ) {
    const hz = frequency(note);
    const start = at + time;
    const rise = Math.min(length * 0.44, attack);
    const filter = context.createBiquadFilter();
    const count = kind === "choir" ? 3 : kind === "viol" ? 2 : 1;

    filter.Q.value = 0.27;
    filter.frequency.setValueAtTime(hz * 2, start);
    filter.frequency.exponentialRampToValueAtTime(
      hz * (kind === "horn" ? 7 : 4.4),
      start + rise,
    );
    filter.frequency.exponentialRampToValueAtTime(hz * 1.65, start + length);
    filter.connect(envelope(time, length, level, rise, pan, "swell"));

    for (let j = 0; j < count; j += 1) {
      const osc = context.createOscillator();
      const vibrato = context.createOscillator();
      const depth = context.createGain();
      const tune = (j - (count - 1) / 2) * 8;

      osc.setPeriodicWave(wave(context, kind));
      osc.frequency.value = hz;
      osc.detune.setValueAtTime(tune - 11, start);
      osc.detune.linearRampToValueAtTime(tune, start + Math.min(0.09, rise));
      osc.detune.linearRampToValueAtTime(tune + drift, start + length);
      vibrato.frequency.value = 4.25 + random() * 1.1;
      depth.gain.setValueAtTime(0, start);
      depth.gain.linearRampToValueAtTime(4, start + length * 0.58);
      vibrato.connect(depth).connect(osc.detune);
      vibrato.start(start);
      vibrato.stop(start + length);
      osc.connect(filter);
      osc.start(start);
      osc.stop(start + length + 0.002);
    }

    if (kind === "viol") {
      air(time, length, 1300, 900, level * 0.126, rise, 0.75, pan, "swell");
    }
  }

  function choir(
    time: number,
    notes: ReadonlyArray<number>,
    length: number,
    level: number,
    attack: number,
    drift = 0,
  ) {
    notes.forEach((note, index) =>
      sing(
        "choir",
        time + index * 0.015,
        note,
        length,
        level,
        (index - (notes.length - 1) / 2) * 0.23,
        attack,
        drift,
      ),
    );
  }

  function murmur(
    time: number,
    note: number,
    level: number,
    length: number,
    pan: number,
  ) {
    sing("choir", time, note, length, level * 0.55, pan, length * 0.19);
    air(
      time,
      length,
      1220,
      410,
      level * 0.38,
      length * 0.3,
      1.14,
      -pan,
      "swell",
    );
  }

  function paper(
    time: number,
    level: number,
    pan: number,
    length: number,
    leather = false,
  ) {
    const pitch = leather ? 0.69 : 1;

    air(
      time,
      length,
      1120 * pitch,
      4160 * pitch,
      level * 0.64,
      length * 0.44,
      0.72,
      pan,
      "swell",
    );
    air(
      time + length * 0.55,
      length * 0.48,
      3950 * pitch,
      745,
      level,
      0.004,
      1.36,
      pan,
    );
    air(
      time + length * 0.68,
      length * 0.23,
      3120,
      1100,
      level * 0.54,
      0.002,
      0.85,
      pan,
    );

    if (leather) {
      wood(time + length * 0.78, 237, level * 0.51, pan);
    }
  }

  return {
    air,
    partial,
    wood,
    block,
    drum,
    lute,
    harp,
    bell,
    glass,
    drop,
    sing,
    choir,
    murmur,
    paper,
    random,
  };
}
