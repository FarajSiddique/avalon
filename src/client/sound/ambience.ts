import { instruments } from "./instruments";
import { roomInput } from "./room";

export const AMBIENCE_FADE_IN = 0.84;
export const AMBIENCE_FADE_OUT = 1.2;

const PHRASE_SECONDS = 20.35;
const LEVEL = 1.51 * 1.25;
const LUTE = [
  [1, -12],
  [1.14, -5],
  [2.46, 2],
  [3.32, 0],
  [8.43, -17],
  [8.59, -5],
  [9.81, 0],
  [11.6, -3],
  [15.28, -12],
  [15.38, -5],
  [16.11, 2],
  [17.75, -5],
  [18.28, 0],
] as const;

function hearth(bus: GainNode, at: number, phrase: number): void {
  const { air, random, lute, sing } = instruments(bus, at, 59_160 + phrase);

  for (let i = 0; i < 11; i += 1) {
    const time = i * 1.85 + random() * 0.6;

    air(
      time,
      4.5,
      175 + random() * 80,
      290,
      0.049,
      1.7,
      0.55,
      random() - 0.5,
      "swell",
    );
    air(time, 3.7, 640, 260, 0.014, 1.5, 0.55, random() - 0.5, "swell");
  }

  for (let i = 0; i < 88; i += 1) {
    const time = random() * PHRASE_SECONDS;
    const pan = random() * 1.3 - 0.65;
    const level = 0.009 + 0.072 * random() ** 3;

    air(
      time,
      0.013 + random() * 0.045,
      950 + random() * 2450,
      520,
      level,
      0.001,
      0.68,
      pan,
    );

    if (random() < 0.23) {
      air(time + 0.028, 0.021, 3250, 860, level * 0.46, 0.001, 0.8, pan);
    }
  }

  for (const [time, note] of LUTE) {
    if (phrase === 0 || random() > 0.35) {
      lute(time, note, 3.7, 0.014, Math.sin(time) * 0.41);
    }
  }

  sing("viol", 3.8, -12, 6.9, 0.004, -0.2, 3.2);
  sing("viol", 11.4, -17, 8.9, 0.004, 0.1, 3.7);
}

export interface AmbienceHandle {
  stop: (seconds?: number) => void;
}

export function startAmbience(
  context: BaseAudioContext,
  out: AudioNode,
  at = context.currentTime,
): AmbienceHandle {
  const bus = context.createGain();

  bus.connect(roomInput(out, "hearth"));
  bus.gain.setValueAtTime(0, at);
  bus.gain.linearRampToValueAtTime(LEVEL, at + AMBIENCE_FADE_IN);

  let stopped = false;

  function schedule(start: number, phrase: number): ConstantSourceNode {
    hearth(bus, start, phrase);
    const marker = context.createConstantSource();
    const next = start + PHRASE_SECONDS;

    marker.offset.value = 0;
    marker.connect(bus);

    marker.onended = () => {
      if (stopped) {
        return;
      }

      try {
        clock = schedule(Math.max(context.currentTime, next), phrase + 1);
      } catch {
        stopped = true;
      }
    };

    marker.start(start);
    marker.stop(next - 2);

    return marker;
  }

  let clock = schedule(at, 0);

  return {
    stop(seconds = AMBIENCE_FADE_OUT) {
      if (stopped) {
        return;
      }

      stopped = true;
      const now = context.currentTime;
      const level = bus.gain.value;

      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(level, now);
      bus.gain.linearRampToValueAtTime(0, now + seconds);
      clock.onended = () => bus.disconnect();
      clock.stop(now + seconds + 0.01);
    },
  };
}
