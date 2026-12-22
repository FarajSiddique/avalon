import type { CueName } from "@/client/sound";
import type { Alignment } from "@/shared/roles";
import type { GameView } from "@/shared/views";

export const RESULT_TIMELINE = {
  shuffle: 0,
  turns: [600, 950, 1700],
  breath: 1050,
  outcome: 2050,
  score: 2200,
  crown: 2350,
  landed: 2750,
  end: 2950,
  rest: 5500,
} as const;

export function cardTurns(count: number): Array<number> {
  const [first = 600, second = 950, last = 1700] = RESULT_TIMELINE.turns;

  if (count <= 1) {
    return count === 1 ? [last] : [];
  }

  const gap = count > 2 ? Math.min(second - first, 700 / (count - 2)) : 0;

  return [
    ...Array.from({ length: count - 1 }, (_, i) => Math.round(first + i * gap)),
    last,
  ];
}

export const REVEAL_TIMELINE = {
  turn: 700,
  tally: 1000,
  pip: 1350,
  crown: 1650,
  end: 2300,
  rest: 4000,
} as const;

export const LADY_LINE_REST = 6000;

export const BIG_SCREEN_REVEAL = {
  vote: 6000,
  quest: 7000,
} as const;

export type GameOverPhase = Extract<GameView["phase"], { name: "game_over" }>;

export const ENDING_OPENING = {
  solid: 420,
  strike: 2200,
} as const;

export const ENDING_BRANCH = {
  merlin: 700,
  eclipse: 300,
  verdict: 1800,
  roles: 240,
  end: 3300,
} as const;

export const SHORT_ENDING = {
  verdict: 1000,
  roles: 1240,
  end: 2500,
} as const;

export const LATE_CUE = 250;

export const VERDICT_ACCENT: Record<Alignment, number> = {
  good: 1200,
  evil: 1300,
};

export function verdictCue(winner: Alignment, verdict: number): TimedCue {
  return {
    cue: winner === "good" ? "good-wins" : "evil-wins",
    at: Math.max(0, verdict - VERDICT_ACCENT[winner]),
  };
}

export interface EndingBeats {
  solid: number;
  strike: number;
  merlin: number;
  verdict: number;
  roles: number;
  end: number;
}

export interface TimedCue {
  cue: CueName;
  at: number;
}

export interface EndingScript {
  beats: EndingBeats;
  cues: ReadonlyArray<TimedCue>;
}

export interface EndingFrame {
  solid: boolean;
  struck: boolean;
  merlin: boolean;
  verdict: boolean;
  turned: boolean;
  done: boolean;
  cues: ReadonlyArray<CueName>;
}

const OPENING: EndingScript = {
  beats: {
    solid: ENDING_OPENING.solid,
    strike: ENDING_OPENING.strike,
    merlin: ENDING_OPENING.strike,
    verdict: ENDING_OPENING.strike,
    roles: ENDING_OPENING.strike,
    end: ENDING_OPENING.strike,
  },
  cues: [{ cue: "charm-rise", at: 0 }],
};

function branch(start: EndingScript, winner: Alignment): EndingScript {
  const { strike } = start.beats;
  const verdict = strike + ENDING_BRANCH.verdict;
  const roles = verdict + ENDING_BRANCH.roles;
  const struck: ReadonlyArray<TimedCue> =
    winner === "good"
      ? [{ cue: "rebound", at: strike }]
      : [
          { cue: "assassin-strike", at: strike },
          { cue: "eclipse", at: strike + ENDING_BRANCH.eclipse },
        ];

  return {
    beats: {
      ...start.beats,
      merlin: strike + ENDING_BRANCH.merlin,
      verdict,
      roles,
      end: strike + ENDING_BRANCH.end,
    },
    cues: [...start.cues, ...struck, verdictCue(winner, verdict)],
  };
}

const SHORT: EndingScript = {
  beats: {
    solid: 0,
    strike: 0,
    merlin: 0,
    verdict: SHORT_ENDING.verdict,
    roles: SHORT_ENDING.roles,
    end: SHORT_ENDING.end,
  },
  cues: [{ cue: "eclipse", at: 0 }, verdictCue("evil", SHORT_ENDING.verdict)],
};

export function endingScript(phase: GameOverPhase): EndingScript {
  return phase.assassinTargetId === null
    ? SHORT
    : branch(OPENING, phase.winner);
}

export function endingFrame(script: EndingScript, at: number): EndingFrame {
  const { beats } = script;

  return {
    solid: at >= beats.solid,
    struck: at >= beats.strike,
    merlin: at >= beats.merlin,
    verdict: at >= beats.verdict,
    turned: at >= beats.roles,
    done: at >= beats.end,
    cues: script.cues.filter((c) => c.at <= at).map((c) => c.cue),
  };
}

export function ms(value: number): string {
  return `${value}ms`;
}
