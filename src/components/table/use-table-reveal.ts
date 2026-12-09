import { useState, useSyncExternalStore } from "react";
import { noSubscription } from "@/client/no-subscription";
import { play, type CueName } from "@/client/sound";
import { useReducedMotion } from "@/client/use-reduced-motion";
import type { Alignment } from "@/shared/roles";
import type {
  GameView,
  PlayerId,
  ProposalRecord,
  QuestCard,
  QuestView,
} from "@/shared/views";
import { questCards } from "./quest-cards";
import {
  cardTurns,
  ENDING_TIMELINE,
  RESULT_TIMELINE,
  REVEAL_TIMELINE,
} from "./timelines";

interface TimedCue {
  cue: CueName;
  at: number;
}

class RevealClock {
  reached = -1;

  constructor(
    private readonly marks: ReadonlyArray<number>,
    private readonly cues: ReadonlyArray<TimedCue>,
  ) {}

  subscribe = (change: () => void): (() => void) => {
    const timers = this.marks.map((at) =>
      window.setTimeout(() => {
        this.reached = Math.max(this.reached, at);
        change();
      }, at),
    );
    const handles = this.cues.map(({ cue, at }) =>
      play(cue, { delay: at / 1000 }),
    );

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      handles.forEach((handle) => handle.stop());
    };
  };

  read = (): number => this.reached;
}

const VOTE_MARKS = [
  REVEAL_TIMELINE.turn,
  REVEAL_TIMELINE.tally,
  REVEAL_TIMELINE.pip,
  REVEAL_TIMELINE.crown,
  REVEAL_TIMELINE.end,
];

function voteClock(approved: boolean): RevealClock {
  const opening: Array<TimedCue> = [
    { cue: "suspense", at: 0 },
    { cue: "votes-turn", at: REVEAL_TIMELINE.turn },
  ];

  return new RevealClock(
    VOTE_MARKS,
    approved
      ? [...opening, { cue: "approved", at: REVEAL_TIMELINE.tally }]
      : [
          ...opening,
          { cue: "rejected", at: REVEAL_TIMELINE.tally },
          { cue: "track-advance", at: REVEAL_TIMELINE.pip },
          { cue: "crown-pass", at: REVEAL_TIMELINE.crown },
        ],
  );
}

function questClock(
  cards: ReadonlyArray<QuestCard>,
  turns: ReadonlyArray<number>,
  failed: boolean,
): RevealClock {
  return new RevealClock(
    [
      ...turns,
      RESULT_TIMELINE.outcome,
      RESULT_TIMELINE.score,
      RESULT_TIMELINE.end,
    ],
    [
      { cue: "shuffle", at: RESULT_TIMELINE.shuffle },
      ...cards.map((card, index) => ({
        cue:
          card === "fail" ? ("card-fail" as const) : ("card-success" as const),
        at: turns[index] ?? RESULT_TIMELINE.outcome,
      })),
      {
        cue: failed ? "quest-fail" : "quest-success",
        at: RESULT_TIMELINE.outcome,
      },
      { cue: "score", at: RESULT_TIMELINE.score },
    ],
  );
}

interface EndingMarks {
  start: number;
  verdict: number;
  roles: number;
  end: number;
}

function endingMarks(winner: Alignment, strike: boolean): EndingMarks {
  const start = strike ? ENDING_TIMELINE.strike.after : 0;
  const verdict = start + ENDING_TIMELINE[winner].verdict;

  return {
    start,
    verdict,
    roles: verdict + ENDING_TIMELINE.roles,
    end: verdict + ENDING_TIMELINE.end,
  };
}

function endingClock(
  winner: Alignment,
  strike: boolean,
  marks: EndingMarks,
): RevealClock {
  return new RevealClock(
    [
      ...(strike ? [ENDING_TIMELINE.strike.solid] : []),
      marks.start,
      marks.verdict,
      marks.roles,
      marks.end,
    ],
    [
      ...(strike ? [{ cue: "assassin-strike" as const, at: 0 }] : []),
      {
        cue: winner === "good" ? "good-wins" : "evil-wins",
        at: marks.start,
      },
      { cue: "votes-turn", at: marks.roles },
    ],
  );
}

export type Before = Pick<
  GameView,
  "rejections" | "proposals" | "quests" | "questIndex" | "score" | "leaderId"
>;

type Opened =
  | { kind: "vote"; record: ProposalRecord; timedOut: ReadonlyArray<PlayerId> }
  | {
      kind: "quest";
      index: number;
      quest: QuestView;
      cards: ReadonlyArray<QuestCard>;
      turns: ReadonlyArray<number>;
      timedOut: boolean;
    }
  | {
      kind: "ending";
      winner: Alignment;
      strike: boolean;
      marks: EndingMarks;
    }
  | { kind: "answer"; targetId: PlayerId; alignment: Alignment }
  | {
      kind: "lady";
      holderId: PlayerId;
      targetId: PlayerId;
      uses: number;
      draft: string;
    };

type Open = Opened & {
  before: Before;
  clock: RevealClock;
  skipped: boolean;
};

interface Held {
  seen: GameView;
  link: number;
  open: Open | null;
  queue: ReadonlyArray<Open>;
  missed: ReadonlyArray<Open>;
}

const QUIET = new RevealClock([], []);

function isLady(open: Open | null): boolean {
  return open?.kind === "answer" || open?.kind === "lady";
}

function draftKey(view: GameView): string {
  const { phase } = view;

  return phase.name === "team_building"
    ? `${view.questIndex}:${view.proposals.length}:${phase.draftIds.join(",")}`
    : phase.name;
}

function settled(held: Held, view: GameView): Held {
  let { open, queue, missed } = held;
  const quiet = view.phase.name === "lady" || view.phase.name === "game_over";

  if (missed.length > 0 && view.phase.name === "game_over") {
    missed = [];
  } else if (missed.length > 0 && !quiet) {
    queue = [...queue, ...missed];
    missed = [];

    if (!open) {
      open = queue[0] ?? null;
      queue = queue.slice(1);
    }
  }

  if (quiet && (isLady(open) || queue.some(isLady))) {
    queue = queue.filter((o) => !isLady(o));

    if (isLady(open)) {
      open = queue[0] ?? null;
      queue = queue.slice(1);
    }
  }

  if (open?.kind === "lady" && open.draft !== draftKey(view)) {
    open = queue[0] ?? null;
    queue = queue.slice(1);
  }

  return open === held.open && queue === held.queue && missed === held.missed
    ? held
    : { ...held, open, queue, missed };
}

function finished(view: Pick<GameView, "quests">): number {
  return view.quests.filter(
    (q) => q.status === "success" || q.status === "fail",
  ).length;
}

function ended(seen: GameView, view: GameView): boolean {
  return seen.phase.name !== "game_over" && view.phase.name === "game_over";
}

function answerIn(seen: GameView, view: GameView): Array<Open> {
  const result = view.you.ladyResults.at(-1);

  return view.you.ladyResults.length > seen.you.ladyResults.length && result
    ? [
        {
          kind: "answer",
          targetId: result.playerId,
          alignment: result.alignment,
          before: seen,
          clock: QUIET,
          skipped: false,
        },
      ]
    : [];
}

function newsIn(seen: GameView, view: GameView): Array<Open> {
  const before: Before = seen;
  const done = finished(view);
  const news: Array<Open> = [];
  const record = view.proposals.at(-1);
  const quest = done > finished(seen) ? view.quests[done - 1] : undefined;
  const fresh = view.timeouts.slice(seen.timeouts.length);

  if (quest) {
    const index = done - 1;
    const cards = questCards(view.code, index, quest);
    const turns = cardTurns(cards.length);

    news.push({
      kind: "quest",
      index,
      quest,
      cards,
      turns,
      timedOut: fresh.some((t) => t.kind === "quest"),
      before,
      clock: questClock(cards, turns, quest.status === "fail"),
      skipped: false,
    });
  } else if (view.proposals.length > seen.proposals.length && record) {
    news.push({
      kind: "vote",
      record,
      timedOut: fresh.flatMap((t) => (t.kind === "vote" ? t.playerIds : [])),
      before,
      clock: voteClock(record.approved),
      skipped: false,
    });
  }

  news.push(...answerIn(seen, view));
  const entry = view.ladyLog.at(-1);

  if (view.ladyLog.length > seen.ladyLog.length && entry) {
    news.push({
      kind: "lady",
      holderId: entry.holderId,
      targetId: entry.targetId,
      uses: view.ladyLog.length,
      draft: draftKey(view),
      before,
      clock: QUIET,
      skipped: false,
    });
  }

  const { phase } = view;

  if (phase.name === "game_over" && ended(seen, view)) {
    const strike = phase.assassinTargetId !== null;
    const marks = endingMarks(phase.winner, strike);

    news.push({
      kind: "ending",
      winner: phase.winner,
      strike,
      marks,
      before: view,
      clock: endingClock(phase.winner, strike, marks),
      skipped: false,
    });
  }

  return news;
}

interface RevealBase {
  before: Before;
  after: Before;
  moving: boolean;
  skipped: boolean;
  skip: () => void;
  close: () => void;
}

export interface VoteReveal extends RevealBase {
  kind: "vote";
  record: ProposalRecord;
  timedOut: ReadonlyArray<PlayerId>;
  turned: boolean;
  tallied: boolean;
  pipped: boolean;
  crowned: boolean;
}

export interface QuestReveal extends RevealBase {
  kind: "quest";
  index: number;
  quest: QuestView;
  cards: ReadonlyArray<QuestCard>;
  timedOut: boolean;
  shown: number;
  settled: boolean;
  scored: boolean;
}

export interface AnswerReveal extends RevealBase {
  kind: "answer";
  targetId: PlayerId;
  alignment: Alignment;
}

export interface LadyLineReveal extends RevealBase {
  kind: "lady";
  holderId: PlayerId;
  targetId: PlayerId;
  uses: number;
}

export type CardReveal = VoteReveal | QuestReveal;

export type TableReveal = CardReveal | AnswerReveal | LadyLineReveal;

export interface EndingReveal extends RevealBase {
  kind: "ending";
  winner: Alignment;
  struck: boolean;
  begun: boolean;
  verdict: boolean;
  turned: boolean;
}

export type Reveal = TableReveal | EndingReveal;

export function useTableReveal(view: GameView, link: number): Reveal | null {
  const still = useReducedMotion();
  const [held, setHeld] = useState<Held>(() => ({
    seen: view,
    link,
    open: null,
    queue: [],
    missed: [],
  }));
  let current = held;

  if (held.link !== link) {
    current =
      view.phase.name === "game_over"
        ? { seen: view, link, open: null, queue: [], missed: [] }
        : {
            ...held,
            seen: view,
            link,
            missed: [...held.missed, ...answerIn(held.seen, view)],
          };
    setHeld(current);
  } else if (
    held.seen.proposals.length !== view.proposals.length ||
    finished(held.seen) !== finished(view) ||
    held.seen.ladyLog.length !== view.ladyLog.length ||
    ended(held.seen, view)
  ) {
    const queue = [...held.queue, ...newsIn(held.seen, view)];
    const open = held.open ?? queue.shift() ?? null;

    current = { ...held, seen: view, open, queue };
    setHeld(current);
  }

  const calm = settled(current, view);

  if (calm !== current) {
    current = calm;
    setHeld(calm);
  }

  const { open, queue } = current;
  const reached = useSyncExternalStore(
    open && !open.skipped ? open.clock.subscribe : noSubscription,
    open ? open.clock.read : () => -1,
    () => -1,
  );

  if (!open) {
    return null;
  }

  const done = still || open.skipped;
  const at = (mark: number) => done || reached >= mark;
  const base: RevealBase = {
    before: open.before,
    after: queue[0]?.before ?? view,
    skipped: open.skipped,
    moving: false,
    skip: () =>
      setHeld((h) =>
        h.open ? { ...h, open: { ...h.open, skipped: true } } : h,
      ),
    close: () =>
      setHeld((h) => ({
        ...h,
        open: h.queue[0] ?? null,
        queue: h.queue.slice(1),
      })),
  };

  if (open.kind === "answer") {
    return {
      ...base,
      kind: "answer",
      targetId: open.targetId,
      alignment: open.alignment,
    };
  }

  if (open.kind === "lady") {
    return {
      ...base,
      kind: "lady",
      holderId: open.holderId,
      targetId: open.targetId,
      uses: open.uses,
    };
  }

  if (open.kind === "ending") {
    const { marks } = open;

    return {
      ...base,
      kind: "ending",
      winner: open.winner,
      struck: !open.strike || at(ENDING_TIMELINE.strike.solid),
      begun: at(marks.start),
      verdict: at(marks.verdict),
      turned: at(marks.roles),
      moving: !done && reached < marks.end,
    };
  }

  if (open.kind === "vote") {
    return {
      ...base,
      kind: "vote",
      record: open.record,
      timedOut: open.timedOut,
      turned: at(REVEAL_TIMELINE.turn),
      tallied: at(REVEAL_TIMELINE.tally),
      pipped: at(REVEAL_TIMELINE.pip),
      crowned: at(REVEAL_TIMELINE.crown),
      moving: !done && reached < REVEAL_TIMELINE.end,
    };
  }

  return {
    ...base,
    kind: "quest",
    index: open.index,
    quest: open.quest,
    cards: open.cards,
    timedOut: open.timedOut,
    shown: done
      ? open.cards.length
      : open.turns.filter((turn) => turn <= reached).length,
    settled: at(RESULT_TIMELINE.outcome),
    scored: at(RESULT_TIMELINE.score),
    moving: !done && reached < RESULT_TIMELINE.end,
  };
}
