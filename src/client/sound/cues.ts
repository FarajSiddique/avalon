import { instruments, type Instruments } from "./instruments";
import { roomInput, type Room } from "./room";
import { frequency, pitch } from "./scale";
import { breath, chime, glide, harp, pad, thump } from "./synth";
import { ROLES, type Role } from "@/shared/roles";

export interface CueOptions {
  delay?: number;
  index?: number;
}

interface CueSpec {
  length: number;
  vibrate?: ReadonlyArray<number>;
  room: Room;
  level: number;
  render: (out: AudioNode, at: number, index: number) => void;
}

const REVEAL_LEAD_LEVEL = 0.867;

const RIPPLES = [
  [0, 0, 57_013],
  [5, 7, 1_628_969_118],
  [9, 14, 594_991_867],
] as const;

function cue(
  room: Room,
  length: number,
  level: number,
  seed: number,
  play: (band: Instruments, index: number) => void,
  vibrate?: ReadonlyArray<number>,
): CueSpec {
  return {
    length,
    room,
    level,
    vibrate,
    render: (out, at, index) => play(instruments(out, at, seed), index),
  };
}

function firefly(
  { partial }: Instruments,
  note: number,
  pan: number,
  off = false,
) {
  const hz = frequency(note + 7);

  partial(0, hz, 0.254, 0.042, 0.35 * 0.254, pan, 1, "swell");
  partial(
    0.02,
    hz * 1.006,
    0.254 * 0.85,
    0.042 * 0.31,
    0.254 * 0.2,
    -pan,
    1,
    "swell",
  );
  partial(
    0,
    hz * 2.002,
    0.254 * 0.71,
    0.042 * 0.2,
    0.32 * 0.254,
    -pan,
    1,
    "swell",
  );
  partial(
    0.037,
    frequency(note + 19),
    0.243,
    0.022,
    0.006,
    -pan,
    off ? 1.17 : 0.951,
  );
}

function verdict({ sing, bell, drum }: Instruments, approved: boolean) {
  const notes = approved ? [-12, -5, 4] : [-17, -9, 0];

  notes.forEach((note, index) =>
    sing("choir", 0.014 * index, note, 1.64, 0.031, (index - 1) * 0.27, 0.21),
  );
  sing("choir", 0.441, approved ? 7 : -12, 1.39, 0.03, 0.35, 0.13);

  if (approved) {
    bell(0.02, 7, 1.73, 0.036);
  } else {
    drum(0.035, 94, 0.086, 0.87);
  }
}

function questCard({ paper, wood, bell, drum }: Instruments, success: boolean) {
  paper(0, 0.079, 0, 0.155, true);

  if (success) {
    bell(0.077, 0, 0.64, 0.064, 0.18);
    wood(0.076, frequency(-3), 0.034 * 0.71);
    bell(0.082, 9, 0.35, 0.017);
  } else {
    drum(0.08, 89, 0.097, 0.53);
    bell(0.08, -9, 0.68, 0.079, -0.19);
  }
}

const openingDrums = ({ drum }: Instruments) => {
  drum(0.02, 100, 0.133);
  drum(0.58, 116, 0.088);
  drum(0.78, 126, 0.102);
};

const STAR_TIMES = [0.19, 0.322, 0.43, 0.514, 0.71, 1.117] as const;

function starHarp(
  star: Instruments["harp"],
  notes: readonly [number, number, number, number, number, number],
  level: number,
  last: number,
) {
  STAR_TIMES.forEach((time, index) =>
    star(
      time,
      notes[index] ?? 0,
      1.63 - time * 0.51,
      index === STAR_TIMES.length - 1 ? last : level,
      Math.sin(index * 1.41) * 0.47,
    ),
  );
}

function legacy(
  length: number,
  render: (context: BaseAudioContext, out: AudioNode, at: number) => void,
): CueSpec {
  return {
    length,
    room: "dry",
    level: 1,
    render: (out, at) => render(out.context, out, at),
  };
}

function flick(
  context: BaseAudioContext,
  out: AudioNode,
  at: number,
  centre: number,
  gain: number,
  offset: number,
): void {
  breath(context, out, at, 0.11, {
    from: centre,
    to: centre * 0.6,
    gain: gain * 1.8,
    q: 1.4,
    offset,
  });
}

const sounds = {
  tap: {
    length: 0.3,
    room: "dry",
    level: 1,
    render: (out, at) =>
      harp(out.context, out, at, pitch(7), { gain: 0.07, decay: 0.24 }),
  },
  copy: {
    length: 0.36,
    room: "dry",
    level: 1,
    render: (out, at) => {
      chime(out.context, out, at, pitch(8), { gain: 0.08, decay: 0.26 });
      chime(out.context, out, at + 0.08, pitch(10), {
        gain: 0.08,
        decay: 0.26,
      });
    },
  },
  "sound-on": cue("hearth", 1.25, 1.222, 62_919, ({ wood, lute }) => {
    wood(0, frequency(0), 0.054);
    lute(0.03, -5, 0.68, 0.06);
    lute(0.139, 2, 0.71, 0.06, Math.sin(2) * 0.31);
    lute(0.22, 7, 1.02, 0.06, Math.sin(4) * 0.31);
  }),
  "toggle-on": cue("hearth", 0.28, 1.222, 2_198_976_500, ({ wood }) => {
    wood(0, frequency(0), 0.06);
    wood(0.054, frequency(5), 0.054);
  }),
  "toggle-off": cue("hearth", 0.28, 1.222, 1_685_992_244, ({ wood }) => {
    wood(0, frequency(0), 0.055);
    wood(0.055, frequency(-5), 0.05);
  }),
  join: {
    length: 1.55,
    room: "lake",
    level: 0.943,
    render: (out, at, index) => {
      const step = index % RIPPLES.length;
      const [drip, note, seed] = RIPPLES[step] ?? RIPPLES[0];
      const { drop, glass } = instruments(out, at, seed);

      drop(0, drip, 0.04, (step - 1) * 0.31);
      glass(0.04, note, 1.44, 0.062, (step - 1) * 0.34);
    },
  },
  ready: cue("lake", 1, 0.976, 61_309, ({ drop, glass }) => {
    drop(0, 3, 0.053);
    glass(0.04, 7, 0.52, 0.061);
    glass(0.22, 14, 0.74, 0.072);
  }),
  unready: cue("lake", 0.7, 0.976, 2_684_842_186, ({ drop, glass }) => {
    drop(0, 2, 0.055);
    glass(0.02, 2, 0.51, 0.054);
  }),
  "all-ready": cue("keep", 2.35, 0.758, 52_181, ({ sing, bell, drum }) => {
    sing("horn", 0, -5, 0.4, 0.081);
    sing("horn", 0.31, 0, 1.35, 0.087);
    bell(0.32, 7, 1.73, 0.057);
    drum(0.32, 132, 0.079, 0.65);
  }),
  start: cue(
    "keep",
    3.8,
    0.689,
    61_847,
    ({ drum, wood, bell, sing, choir }) => {
      drum(0, 82, 0.164);
      wood(0.27, 212, 0.08);
      drum(0.43, 103, 0.143);
      bell(0.46, -5, 3.04, 0.081);
      sing("horn", 0.49, -12, 0.88, 0.12);
      sing("horn", 1.2, -5, 1.92, 0.107);
      choir(0.7, [-12, 0], 2.84, 0.029, 0.71);
    },
  ),
  away: cue("hearth", 0.39, 1.28, 32_003, ({ wood }) => {
    wood(0, 534, 0.052);
    wood(0.138, 291, 0.052);
  }),
  back: cue("hearth", 0.36, 1.28, 3_843_572_809, ({ wood }) => {
    wood(0, 294, 0.052);
    wood(0.084, 531, 0.052);
  }),
  reconnected: cue("hearth", 0.5, 1.28, 3_406_320_402, ({ wood }) => {
    wood(0, 298, 0.052);
    wood(0.097, 364, 0.052);
    wood(0.227, 584, 0.052);
  }),
  "clouds-part": cue("hearth", 0.54, 1.13, 37_925, ({ air }) => {
    air(0, 0.47, 290, 3400, 0.042, 0.47 * 0.74, 0.77, 0.27, "swell");
    air(
      0.018,
      0.47 * 0.97,
      600,
      5750,
      0.042 * 0.36,
      0.47 * 0.68,
      1.25,
      -0.27,
      "swell",
    );
  }),
  constellation: cue(
    "hearth",
    2.2,
    1.13,
    912_153_182,
    ({ harp: star, glass }) => {
      star(0.04, -5, 1.76, 0.057, -0.21);
      starHarp(star, [0, 7, 14, 9, 16, 12], 0.045, 0.063);
      glass(1.117, 19, 0.87, 0.023, 0.3);
    },
  ),
  "constellation-merlin": cue(
    "lake",
    2.6,
    0.94,
    7002,
    ({ choir, glass, harp: star }) => {
      choir(0.03, [-12, -5, 2, 6], 2.4, 0.014, 0.35);
      [31, 30, 26, 23, 21, 18].forEach((note, index) =>
        glass(
          0.06 + index * 0.13,
          note,
          1.1 - index * 0.08,
          0.026,
          Math.sin(index * 1.9) * 0.5,
        ),
      );
      star(0.84, -12, 1.6, 0.05, 0);
      star(0.86, 7, 1.5, 0.045, 0.2);
      glass(0.9, 19, 1.2, 0.03, -0.2);
    },
  ),
  "constellation-percival": cue(
    "hearth",
    2.4,
    1.102,
    7101,
    ({ harp: star, bell }) => {
      star(0.04, -5, 1.76, 0.057, -0.21);
      starHarp(star, [0, 4, 7, 12, 16, 19], 0.045, 0.063);
      bell(1.117, 24, 1.1, 0.02, 0.2);
    },
  ),
  "constellation-evil": cue(
    "lake",
    2.6,
    1.102,
    7301,
    ({ partial, harp: star, glass }) => {
      partial(0.01, frequency(7), 1.4, 0.016, 0.55, -0.3, 1, "swell");
      partial(0.12, frequency(8), 1.3, 0.012, 0.55, 0.3, 1, "swell");
      star(0.04, -5, 1.7, 0.05, -0.21);
      starHarp(star, [12, 10, 7, 8, 3, 1], 0.042, 0.06);
      glass(1.117, 8, 0.9, 0.022, 0.3);
    },
  ),
  "clouds-close": cue("lake", 0.52, 1.164, 53_254, ({ air, drop }) => {
    air(0, 0.34, 2650, 310, 0.087, 0.12, 0.98, 0, "swell");
    drop(0.22, -5, 0.04);
  }),
  confirm: cue("lake", 1.13, 1.164, 2_597_718_139, ({ drop, glass }) => {
    drop(0, -3, 0.083);
    drop(0.063, 4, 0.052);
    glass(0.063, 7, 0.63, 0.043);
    glass(0.17, 12, 0.82, 0.05);
  }),
  crown: cue("keep", 1.95, 1.033, 53_255, ({ bell, sing }) => {
    bell(0, 0, 1.16, 0.075, -0.21);
    bell(0.215, 7, 1.42, 0.065, 0.21);
    sing("horn", 0.206, -5, 0.78, 0.059, 0.18);
  }),
  pick: cue("lake", 0.42, 0.84, 0, (band, index) => {
    const step = index % 3;

    firefly(band, [0, 4, 7][step] ?? 0, (step - 1) * 0.2);
  }),
  unpick: cue("lake", 0.42, 0.84, 0, (band) => firefly(band, -5, 0.4, true)),
  "team-complete": cue("keep", 1.28, 0.85, 60_236, ({ bell }) => {
    bell(0, 0, 0.9, 0.062);
    bell(0.053, 2, 0.88, 0.062, Math.sin(2) * 0.31);
    bell(0.134, 7, 1.17, 0.062, Math.sin(4) * 0.31);
  }),
  propose: cue("keep", 1.67, 0.85, 60_236, ({ drum, sing }) => {
    drum(0, 137, 0.102);
    sing("horn", 0.08, -5, 0.4, 0.088);
    sing("horn", 0.399, 2, 0.87, 0.088);
  }),
  "vote-lock": cue(
    "keep",
    0.67,
    1.16,
    74_476,
    ({ murmur, lute }) => {
      murmur(0, -5, 0.048, 0.383, -0.13);
      murmur(0.089, 2, 0.032, 0.407, 0.21);
      lute(0.042, -12, 0.241, 0.039);
    },
    [14],
  ),
  "vote-in": cue("keep", 0.31, 1.16, 4_001_710_485, ({ murmur }, index) =>
    murmur(0, 2, 0.023, 0.144, ((index % 3) - 1) * 0.31),
  ),
  suspense: cue("dry", 0.84, REVEAL_LEAD_LEVEL, 713, ({ drum, sing, air }) => {
    drum(0.012, 126, 0.051, 0.318);
    drum(0.2, 145, 0.033, 0.184);
    sing("viol", 0, -5, 0.79, 0.019, 0.09, 0.54);
    air(0.03, 0.737, 389, 1790, 0.023, 0.57, 0.9, 0, "swell");
  }),
  "votes-turn": cue(
    "dry",
    0.32,
    REVEAL_LEAD_LEVEL,
    1_756_225_877,
    ({ paper }) => {
      for (let j = 0; j < 4; j += 1) {
        paper(0.035 * j, 0.044, j * 0.196 - 0.28, 0.145);
      }
    },
  ),
  approved: cue("lake", 2, 1, 39_902, (band) => verdict(band, true)),
  rejected: cue("lake", 2.1, 0.95, 39_902, (band) => verdict(band, false)),
  "track-advance": cue("lake", 0.24, 0.95, 3_081_210_986, ({ wood }) =>
    wood(0, 352, 0.046, -0.14),
  ),
  "crown-pass": cue("lake", 0.94, 0.95, 2_205_614_239, ({ air, partial }) => {
    air(0, 0.218, 890, 3100, 0.037, 0.112, 1.1, 0.31, "swell");
    const parts = [
      [1, 0.69, 1],
      [1.503, 0.38, 0.7],
      [2.36, 0.32, 0.36],
      [3.18, 0.16, 0.19],
      [5.09, 0.11, 0.112],
    ] as const;

    for (const [ratio, weight, length] of parts) {
      partial(
        0.129,
        frequency(2) * ratio,
        0.65 * length,
        0.027 * weight,
        0.0015,
        0.26,
      );
    }

    air(0.129, 0.037, 5100, 2050, 0.027 * 0.48, 0.001, 0.68, 0.26);
  }),
  deal: cue("hearth", 1.2, 1.29, 53_790, ({ paper, wood }) => {
    paper(0, 0.139, -0.32, 0.248);
    paper(0.176, 0.121, 0.31, 0.23);
    wood(0.351, frequency(-5), 0.049, 0.31);
  }),
  "card-play": cue(
    "hearth",
    0.84,
    1.029,
    60_234,
    ({ paper, air, wood }) => {
      paper(0, 0.115, -0.2, 0.27);
      air(0.18, 0.37, 640, 1880, 0.051, 0.19, 0.92, 0.09, "swell");
      wood(0.529, frequency(-5), 0.094);
    },
    [16],
  ),
  "card-in": cue("hearth", 0.41, 1.029, 787_005_692, ({ paper, wood }) => {
    paper(0, 0.075, 0.26, 0.187);
    wood(0.112, frequency(-5), 0.054, 0.24);
  }),
  shuffle: cue("keep", 0.58, 0.853, 61_847, ({ paper }) => {
    [0, 0.063, 0.151, 0.209, 0.326].forEach((time, index) =>
      paper(time, 0.078, Math.sin(index * 2) * 0.34, 0.141, true),
    );
  }),
  "card-success": cue("keep", 0.82, 0.853, 1_972_851_868, (band) =>
    questCard(band, true),
  ),
  "card-fail": cue("keep", 0.86, 0.736, 2_335_827_403, (band) =>
    questCard(band, false),
  ),
  "quest-success": cue(
    "keep",
    2.45,
    0.853,
    3_693_909_751,
    ({ bell, drum, sing, choir }) => {
      bell(0, 7, 2.31, 0.074);
      drum(0, 103, 0.121);
      sing("horn", 0, 0, 0.57, 0.09);
      sing("horn", 0.49, 4, 1.42, 0.095);
      choir(0.08, [-12, -5], 1.91, 0.025, 0.45);
    },
  ),
  "quest-fail": cue(
    "keep",
    2.45,
    0.736,
    1_103_929_236,
    ({ drum, bell, choir }) => {
      drum(0, 79, 0.152, 1.35);
      bell(0, -9, 2.28, 0.086);
      bell(0.52, -12, 1.74, 0.079);
      choir(0, [-24, -12], 2, 0.034, 0.45, -18);
    },
  ),
  score: cue("keep", 0.5, 0.853, 2_909_955_296, ({ wood, bell }) => {
    wood(0, frequency(-10), 0.047 * 0.71);
    bell(0.006, 2, 0.35, 0.047 * 0.5);
  }),
  "lady-pass": cue("hearth", 2.1, 0.898, 58_086, ({ lute }) => {
    const arc = [
      [0, -12, 1],
      [0.08, -5, 1],
      [0.17, 2, 1],
      [0.308, 7, 1.65],
      [0.53, 2, 1.25],
    ] as const;

    arc.forEach(([time, note, length], index) =>
      lute(
        time,
        note,
        length,
        index === 4 ? 0.065 * 0.53 : 0.065,
        Math.sin(2 * index) * 0.31,
      ),
    );
  }),
  "assassin-aim": cue("lake", 1.4, 1.33, 74_534, ({ partial, air, glass }) => {
    partial(0.005, frequency(7), 0.47, 0.019, 0.47 * 0.49, -0.28, 1, "swell");
    partial(
      0.027,
      frequency(19),
      0.47 * 0.8,
      0.019 * 0.26,
      0.47 * 0.31,
      0.28,
      1,
      "swell",
    );
    partial(0.113, frequency(8), 0.438, 0.014, 0.438 * 0.49, 0.24, 1, "swell");
    partial(
      0.135,
      frequency(20),
      0.438 * 0.8,
      0.014 * 0.26,
      0.438 * 0.31,
      -0.24,
      1,
      "swell",
    );
    air(0.101, 0.283, 823, 3820, 0.012, 0.283 * 0.69, 0.88, 0.21, "swell");
    air(
      0.101 + 0.283 * 0.19,
      0.283 * 0.94,
      1790,
      471,
      0.012 * 0.57,
      0.283 * 0.58,
      0.74,
      -0.21,
      "swell",
    );
    glass(0.33, -5, 0.46, 0.032);
  }),
  "assassin-strike": cue(
    "hearth",
    2.2,
    1.13,
    74_505,
    ({ block, air, drum }) => {
      block(0.023, 215, 0.044, 0.14, -0.23);
      air(0.171, 0.175, 288, 971, 0.063, 0.131, 0.7, 0.23, "swell");
      block(0.42, 162, 0.119, 0.691);
      drum(0.437, 94, 0.123, 0.631);
      block(0.482, 300, 0.046, 0.234, 0.315);
      block(0.598, 224, 0.038, 0.193, -0.24);
    },
  ),
  "charm-rise": legacy(1.3, (c, out, at) => {
    glide(c, out, at, pitch(3), pitch(10), 1.1, 0.018);
    [5, 7, 10].forEach((degree, index) =>
      chime(c, out, at + 0.1 + 0.28 * index, pitch(degree), {
        gain: 0.045,
        decay: 0.45,
      }),
    );
    breath(c, out, at, 1.1, {
      from: 1800,
      to: 5200,
      gain: 0.012,
      q: 2,
      offset: 0.6,
    });
  }),
  rebound: legacy(1.2, (c, out, at) => {
    flick(c, out, at, 3200, 0.04, 0.9);
    chime(c, out, at + 0.02, pitch(12), { gain: 0.07, decay: 0.8 });
    harp(c, out, at + 0.02, pitch(7), { gain: 0.07, decay: 0.9 });
    glide(c, out, at + 0.1, pitch(7), pitch(14), 0.45, 0.02);
  }),
  eclipse: legacy(1.6, (c, out, at) => {
    pad(c, out, at, [pitch(-12), pitch(-6)], 1.55, {
      gain: 0.03,
      dark: true,
      attack: 0.35,
    });
    glide(c, out, at + 0.1, pitch(-1), pitch(-8), 1.2, 0.016);
    thump(c, out, at + 0.12, { gain: 0.07, frequency: 62 });
  }),
  "good-wins": cue("keep", 5.4, 0.663, 53_792, (band) => {
    const { sing, choir, drum, bell } = band;

    openingDrums(band);
    sing("horn", 0.02, -5, 0.59, 0.108, 0, 0.092);
    sing("horn", 0.55, -5, 0.25, 0.081, 0, 0.092);
    sing("horn", 0.76, 0, 0.47, 0.111, 0, 0.092);
    choir(0.1, [-17, -5, 2], 1.31, 0.026, 0.36);
    sing("horn", 1.2, 4, 0.91, 0.114, 0.16, 0.092);
    sing("horn", 1.2, -5, 2.2, 0.078, -0.32, 0.092);
    drum(1.2, 103, 0.173, 1.6);
    bell(1.2, 12, 3.65, 0.071, -0.32);
    choir(1.2, [-12, 0, 4], 3.76, 0.033, 0.5);
    sing("horn", 1.93, 2, 0.45, 0.08, 0.16, 0.092);
    sing("horn", 2.29, 0, 2.17, 0.102, 0.19, 0.092);
    bell(2.32, 7, 2.8, 0.044, 0.42);
    drum(2.31, 112, 0.11, 1.3);
  }),
  "evil-wins": cue("keep", 5.5, 0.634, 54_329, (band) => {
    const { sing, choir, drum, bell, air } = band;

    openingDrums(band);
    sing("horn", 0.03, -5, 0.88, 0.104, 0, 0.092);
    sing("horn", 0.67, -6, 0.69, 0.089, 0, 0.092);
    choir(0, [-17, -6], 1.43, 0.028, 0.69, -33);
    air(0, 1.56, 250, 1760, 0.047, 1.18, 0.95, 0, "swell");
    bell(1.3, -5, 4.05, 0.134, -0.29);
    bell(1.324, -17, 3.8, 0.115, 0.23);
    drum(1.3, 78, 0.19, 2.1);
    drum(2.14, 92, 0.1, 1.75);
    choir(1.3, [-24, -12, -9], 3.95, 0.035, 0.33, -25);
    sing("horn", 1.3, -12, 2.93, 0.106, 0.18, 0.092);
    sing("horn", 2.13, -9, 1.05, 0.079, -0.32, 0.092);
    sing("horn", 2.99, -12, 1.82, 0.081, -0.29, 0.092);
  }),
} satisfies Record<string, CueSpec>;

export type CueName = keyof typeof sounds;
export const CUES: Record<CueName, CueSpec> = sounds;
export const CUE_NAMES = Object.keys(CUES).filter((name): name is CueName =>
  Object.hasOwn(CUES, name),
);

const STUDY_OPENERS: ReadonlySet<CueName> = new Set<CueName>([
  "good-wins",
  "evil-wins",
  "join",
  "ready",
  "all-ready",
  "start",
  "clouds-part",
  "constellation",
  "constellation-merlin",
  "constellation-percival",
  "constellation-evil",
  "clouds-close",
  "crown",
  "pick",
  "team-complete",
  "vote-lock",
  "deal",
  "card-play",
  "shuffle",
  "lady-pass",
  "assassin-aim",
  "assassin-strike",
  "sound-on",
  "away",
]);

const STUDY_ONSET_STEP = 0.005;
const STUDY_ONSET = [
  0.157, 0.187, 0.23, 0.282, 0.342, 0.404, 0.465, 0.522, 0.575, 0.623, 0.666,
  0.705, 0.74, 0.772, 0.801, 0.827, 0.851, 0.872, 0.892, 0.909, 0.924, 0.938,
  0.95, 0.961, 0.97, 0.978, 0.984, 0.989, 0.994, 0.997, 0.999, 1,
];

export function opensStudy(cueName: CueName, index: number): boolean {
  const indexed = cueName === "join" || cueName === "pick";

  return STUDY_OPENERS.has(cueName) && (!indexed || index === 0);
}

function studyOnset(
  context: BaseAudioContext,
  out: AudioNode,
  at: number,
): AudioNode {
  const onset = context.createGain();

  onset.gain.setValueCurveAtTime(
    Float32Array.from(STUDY_ONSET),
    at,
    STUDY_ONSET_STEP * (STUDY_ONSET.length - 1),
  );
  onset.connect(out);

  return onset;
}

export function renderCue(
  context: BaseAudioContext,
  out: AudioNode,
  cueName: CueName,
  at: number,
  index = 0,
  limiterSettled = false,
): GainNode {
  const spec = CUES[cueName];
  const bus = context.createGain();
  const room = roomInput(out, spec.room);

  bus.gain.value = spec.level;
  bus.connect(
    limiterSettled && opensStudy(cueName, index)
      ? studyOnset(context, room, at)
      : room,
  );
  spec.render(bus, at, index);

  return bus;
}

export type StarCue =
  | "constellation"
  | "constellation-merlin"
  | "constellation-percival"
  | "constellation-evil";

export function roleStars(role: Role): StarCue {
  if (role === "merlin" || role === "percival") {
    return `constellation-${role}`;
  }

  return ROLES[role].alignment === "evil"
    ? "constellation-evil"
    : "constellation";
}
