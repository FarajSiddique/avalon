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
  end: 2950,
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
} as const;

export type GameOverPhase = Extract<GameView["phase"], { name: "game_over" }>;

export const ENDING_OPENING = {
  solid: 420,
  strike: 2200,
} as const;

export const ENDING_BRANCH = {
  verdict: { good: 1200, evil: 1300 },
  roles: 240,
  end: 700,
} as const;

export const LATE_CUE = 250;

export interface EndingBeats {
  solid: number;
  strike: number;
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
  verdict: boolean;
  turned: boolean;
  done: boolean;
  cues: ReadonlyArray<CueName>;
}

function opening(named: boolean): EndingScript {
  return named
    ? {
        beats: {
          solid: ENDING_OPENING.solid,
          strike: ENDING_OPENING.strike,
          verdict: ENDING_OPENING.strike,
          roles: ENDING_OPENING.strike,
          end: ENDING_OPENING.strike,
        },
        cues: [{ cue: "assassin-strike", at: 0 }],
      }
    : {
        beats: { solid: 0, strike: 0, verdict: 0, roles: 0, end: 0 },
        cues: [],
      };
}

function branch(start: EndingScript, winner: Alignment): EndingScript {
  const { strike } = start.beats;
  const verdict = strike + ENDING_BRANCH.verdict[winner];
  const roles = verdict + ENDING_BRANCH.roles;

  return {
    beats: {
      ...start.beats,
      verdict,
      roles,
      end: verdict + ENDING_BRANCH.end,
    },
    cues: [
      ...start.cues,
      { cue: winner === "good" ? "good-wins" : "evil-wins", at: strike },
      { cue: "votes-turn", at: roles },
    ],
  };
}

export function endingScript(phase: GameOverPhase): EndingScript {
  return branch(opening(phase.assassinTargetId !== null), phase.winner);
}

export function endingFrame(script: EndingScript, at: number): EndingFrame {
  const { beats } = script;

  return {
    solid: at >= beats.solid,
    struck: at >= beats.strike,
    verdict: at >= beats.verdict,
    turned: at >= beats.roles,
    done: at >= beats.end,
    cues: script.cues.filter((c) => c.at <= at).map((c) => c.cue),
  };
}

export function ms(value: number): string {
  return `${value}ms`;
}
