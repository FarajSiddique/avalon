import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { noSnapshot, noSubscription, noop } from "@/client/no-subscription";
import { play, type CueHandle, type CueName } from "@/client/sound";
import { useReducedMotion } from "@/client/use-reduced-motion";
import { useSceneDown } from "@/components/stage/stage-context";
import type { Alignment } from "@/shared/roles";
import type {
  GameView,
  PlayerId,
  ProposalRecord,
  QuestCard,
  QuestView,
} from "@/shared/views";
import { holdForEnding, holdUnseenEnding } from "./ending-hold";
import { questCards } from "./quest-cards";
import {
  cardTurns,
  endingFrame,
  endingScript,
  LADY_LINE_REST,
  LATE_CUE,
  RESULT_TIMELINE,
  REVEAL_TIMELINE,
  type EndingScript,
  type GameOverPhase,
  type TimedCue,
} from "./timelines";

interface Clock {
  subscribe: (change: () => void) => () => void;
  read: () => number;
}

class RevealClock implements Clock {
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

export function voteClock(approved: boolean): RevealClock {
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

export function questClock(
  cards: ReadonlyArray<QuestCard>,
  turns: ReadonlyArray<number>,
  failed: boolean,
): RevealClock {
  return new RevealClock(
    [
      ...turns,
      RESULT_TIMELINE.outcome,
      RESULT_TIMELINE.score,
      RESULT_TIMELINE.landed,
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

export interface ClockHost {
  now: () => number;
  wait: (run: () => void, ms: number) => () => void;
  watch: (change: () => void) => () => void;
  cue: (cue: CueName) => CueHandle;
}

const pageHost: ClockHost = {
  now: () => performance.now(),
  wait: (run, ms) => {
    const timer = window.setTimeout(run, ms);

    return () => window.clearTimeout(timer);
  },
  watch: (change) => {
    document.addEventListener("visibilitychange", change);

    return () => document.removeEventListener("visibilitychange", change);
  },
  cue: (cue) => play(cue),
};

export class EndingClock implements Clock {
  private start: number | null = null;
  private reached = -1;
  private heard = 0;
  private wake: (() => void) | null = null;
  private readonly beats: ReadonlyArray<number>;
  private readonly cues: ReadonlyArray<TimedCue>;

  constructor(
    script: EndingScript,
    private readonly host: ClockHost = pageHost,
  ) {
    this.beats = Object.values(script.beats);
    this.cues = script.cues.toSorted((a, b) => a.at - b.at);
  }

  subscribe = (change: () => void): (() => void) => {
    const { host } = this;
    const handles: Array<CueHandle> = [];
    let cancel = noop;

    const tick = () => {
      cancel();
      this.start ??= host.now();
      const at = host.now() - this.start;

      for (let due = this.cues[this.heard]; due && due.at <= at;) {
        this.heard += 1;

        if (at - due.at <= LATE_CUE) {
          handles.push(host.cue(due.cue));
        }

        due = this.cues[this.heard];
      }

      const beat = Math.max(-1, ...this.beats.filter((b) => b <= at));

      if (beat !== this.reached) {
        this.reached = beat;
        change();
      }

      const next = Math.min(
        ...this.beats.filter((b) => b > at),
        ...this.cues.slice(this.heard).map((c) => c.at),
      );

      cancel = Number.isFinite(next) ? host.wait(tick, next - at) : noop;
    };

    const unwatch = host.watch(tick);

    this.wake = tick;
    tick();

    return () => {
      cancel();
      unwatch();
      this.wake = null;
      handles.forEach((handle) => handle.stop());
    };
  };

  read = (): number => this.reached;

  elapsed = (): number =>
    this.start === null ? 0 : this.host.now() - this.start;

  seek = (at: number): void => {
    this.start = this.host.now() - at;
    this.heard = this.cues.filter((c) => c.at < at).length;
    this.wake?.();
  };
}

export type Before = Pick<
  GameView,
  | "rejections"
  | "proposals"
  | "quests"
  | "questIndex"
  | "score"
  | "leaderId"
  | "phase"
>;

type Opened =
  | {
      kind: "vote";
      record: ProposalRecord;
      timedOut: ReadonlyArray<PlayerId>;
    }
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
      phase: GameOverPhase;
      script: EndingScript;
      elapsed: () => number;
    }
  | { kind: "answer"; targetId: PlayerId; alignment: Alignment }
  | {
      kind: "lady";
      holderId: PlayerId;
      targetId: PlayerId;
      uses: number;
      draft: string;
    };

interface Rest {
  clock: Clock;
  at: number;
}

export type Open = Opened & {
  before: Before;
  clock: Clock;
  rest: Rest | null;
  skipped: boolean;
};

export interface Held {
  seen: GameView;
  link: number;
  open: Open | null;
  queue: ReadonlyArray<Open>;
  missed: ReadonlyArray<Open>;
}

const QUIET = new RevealClock([], []);

export const REST_AT: Record<Opened["kind"], number | null> = {
  vote: REVEAL_TIMELINE.rest,
  quest: RESULT_TIMELINE.rest,
  lady: LADY_LINE_REST,
  answer: null,
  ending: null,
};

function rest(kind: Opened["kind"]): Rest | null {
  const at = REST_AT[kind];

  return at === null ? null : { clock: new RevealClock([at], []), at };
}

export function closed<H extends Pick<Held, "open" | "queue">>(held: H): H {
  return { ...held, open: held.queue[0] ?? null, queue: held.queue.slice(1) };
}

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

  if (open?.kind === "ending" && view.phase.name !== "game_over") {
    open = null;
    queue = [];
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
          rest: null,
          skipped: false,
        },
      ]
    : [];
}

function endingOpen(phase: GameOverPhase, view: GameView): Open {
  const script = endingScript(phase);
  const clock = new EndingClock(script);

  return {
    kind: "ending",
    phase,
    script,
    elapsed: clock.elapsed,
    before: view,
    clock,
    rest: null,
    skipped: false,
  };
}

const ENDED = (): number => Infinity;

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
      rest: rest("quest"),
      skipped: false,
    });
  } else if (view.proposals.length > seen.proposals.length && record) {
    news.push({
      kind: "vote",
      record,
      timedOut: fresh.flatMap((t) => (t.kind === "vote" ? t.playerIds : [])),
      before,
      clock: voteClock(record.approved),
      rest: rest("vote"),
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
      rest: rest("lady"),
      skipped: false,
    });
  }

  const { phase } = view;

  if (phase.name === "game_over" && ended(seen, view)) {
    news.push(endingOpen(phase, view));
  }

  return news;
}

interface RevealBase {
  before: Before;
  after: Before;
  moving: boolean;
  skipped: boolean;
  auto: boolean;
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
  landed: boolean;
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
  phase: GameOverPhase;
  solid: boolean;
  struck: boolean;
  merlin: boolean;
  verdict: boolean;
  turned: boolean;
  played: boolean;
  elapsed: () => number;
}

export type Reveal = TableReveal | EndingReveal;

function keyedSkip(skip: () => void): (change: () => void) => () => void {
  const press = (event: KeyboardEvent) => {
    if (event.key === "Escape" && !document.querySelector("dialog:modal")) {
      skip();
    }
  };

  return () => {
    const release = holdForEnding();

    window.addEventListener("keydown", press);

    return () => {
      window.removeEventListener("keydown", press);
      release();
    };
  };
}

export function relinked(held: Held, view: GameView, link: number): Held {
  if (view.phase.name !== "game_over") {
    return {
      ...held,
      seen: view,
      link,
      missed: [...held.missed, ...answerIn(held.seen, view)],
    };
  }

  return held.seen.phase.name === "game_over"
    ? { ...held, seen: view, link }
    : { seen: view, link, open: null, queue: [], missed: [] };
}

export function useTableReveal(
  view: GameView,
  link: number,
  muted = false,
): Reveal | null {
  const still = useReducedMotion();
  const down = useSceneDown();
  const [held, setHeld] = useState<Held>(() => ({
    seen: view,
    link,
    open: null,
    queue: [],
    missed: [],
  }));
  let current = held;

  if (muted) {
    if (
      held.seen !== view ||
      held.link !== link ||
      held.open ||
      held.queue.length > 0 ||
      held.missed.length > 0
    ) {
      current = { seen: view, link, open: null, queue: [], missed: [] };
      setHeld(current);
    }
  } else if (held.link !== link) {
    current = relinked(held, view, link);
    setHeld(current);
  } else if (
    held.seen.proposals.length !== view.proposals.length ||
    finished(held.seen) !== finished(view) ||
    held.seen.ladyLog.length !== view.ladyLog.length ||
    ended(held.seen, view)
  ) {
    const over = ended(held.seen, view);
    const stale = (o: Open | null) => over && o?.kind === "quest";
    const queue = [
      ...held.queue.filter((o) => !stale(o)),
      ...newsIn(held.seen, view),
    ];
    const open = (stale(held.open) ? null : held.open) ?? queue.shift() ?? null;

    current = { ...held, seen: view, open, queue };
    setHeld(current);
  }

  const calm = settled(current, view);

  if (calm !== current) {
    current = calm;
    setHeld(calm);
  }

  const resting = current.open?.rest ?? null;
  const rested = useSyncExternalStore(
    resting ? resting.clock.subscribe : noSubscription,
    resting ? resting.clock.read : () => -1,
    () => -1,
  );

  if (resting && rested >= resting.at) {
    current = closed(current);
    setHeld(current);
  }

  const { open, queue } = current;
  const reached = useSyncExternalStore(
    open && !open.skipped ? open.clock.subscribe : noSubscription,
    open ? open.clock.read : () => -1,
    () => -1,
  );
  const skip = useCallback(
    () =>
      setHeld((h) =>
        h.open ? { ...h, open: { ...h.open, skipped: true } } : h,
      ),
    [],
  );
  const close = useCallback(() => setHeld(closed), []);
  const playing =
    open?.kind === "ending" &&
    !open.skipped &&
    !still &&
    !down &&
    !endingFrame(open.script, reached).done;
  const hold = useMemo(() => keyedSkip(skip), [skip]);
  const unseen =
    view.phase.name === "game_over" &&
    queue.some((queued) => queued.kind === "ending");

  useSyncExternalStore(playing ? hold : noSubscription, noSnapshot, noSnapshot);
  useSyncExternalStore(
    unseen ? holdUnseenEnding : noSubscription,
    noSnapshot,
    noSnapshot,
  );

  if (!open) {
    const { phase } = view;

    return phase.name === "game_over" && queue.length === 0
      ? {
          before: view,
          after: view,
          moving: false,
          skipped: false,
          auto: false,
          skip: noop,
          close: noop,
          kind: "ending",
          winner: phase.winner,
          phase,
          solid: true,
          struck: true,
          merlin: true,
          verdict: true,
          turned: true,
          played: false,
          elapsed: ENDED,
        }
      : null;
  }

  const done = still || down || open.skipped;
  const at = (mark: number) => done || reached >= mark;
  const base: RevealBase = {
    before: open.before,
    after: queue[0]?.before ?? view,
    skipped: open.skipped,
    moving: false,
    auto: open.rest !== null,
    skip,
    close,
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
    const frame = endingFrame(open.script, done ? Infinity : reached);

    return {
      ...base,
      kind: "ending",
      winner: open.phase.winner,
      phase: open.phase,
      solid: frame.solid,
      struck: frame.struck,
      merlin: frame.merlin,
      verdict: frame.verdict,
      turned: frame.turned,
      moving: playing,
      played: true,
      elapsed: done ? ENDED : open.elapsed,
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
    landed: at(RESULT_TIMELINE.landed),
    moving: !done && reached < RESULT_TIMELINE.end,
  };
}
