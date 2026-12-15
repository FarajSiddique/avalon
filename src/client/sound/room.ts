const ROOMS = {
  hearth: { seconds: 1.1, cutoff: 3600, level: 0.17 },
  lake: { seconds: 2.65, cutoff: 5000, level: 0.33 },
  keep: { seconds: 3.1, cutoff: 2900, level: 0.38 },
};

export type Room = keyof typeof ROOMS | "dry";

const inputs = new WeakMap<AudioNode, Partial<Record<Room, GainNode>>>();

export function seeded(seed: number): () => number {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;

    return (seed >>> 0) / 4_294_967_296;
  };
}

function impulse(context: BaseAudioContext, seconds: number): AudioBuffer {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(2, Math.ceil(rate * seconds), rate);
  const random = seeded(45_145);

  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);

    for (let i = 0; i < data.length; i += 1) {
      const time = i / rate - 0.019;

      if (time >= 0) {
        data[i] =
          (2 * random() - 1) *
          Math.min(1, time * 36) *
          Math.exp((-6.8 * time) / seconds);
      }
    }

    for (let j = 0; j < 12; j += 1) {
      const index = Math.floor((0.021 + random() * 0.092) * rate);

      data[index] = (data[index] ?? 0) + 10 * (random() - 0.5);
    }
  }

  return buffer;
}

export function roomInput(out: AudioNode, room: Room): AudioNode {
  if (room === "dry") {
    return out;
  }

  const rooms = inputs.get(out) ?? {};
  const existing = rooms[room];

  if (existing) {
    return existing;
  }

  const context = out.context;
  const { seconds, cutoff, level } = ROOMS[room];
  const input = context.createGain();
  const tone = context.createBiquadFilter();
  const echo = context.createConvolver();
  const wet = context.createGain();

  tone.frequency.value = cutoff;
  echo.buffer = impulse(context, seconds);
  wet.gain.value = level;
  input.connect(out);
  input.connect(tone).connect(echo).connect(wet).connect(out);
  rooms[room] = input;
  inputs.set(out, rooms);

  return input;
}
