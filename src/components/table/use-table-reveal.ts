import { useState, useSyncExternalStore } from "react";
import { noSubscription } from "@/client/no-subscription";
import { play, type CueName } from "@/client/sound";
import { useReducedMotion } from "@/client/use-reduced-motion";
import type {
  GameView,
  ProposalRecord,
  QuestCard,
  QuestView,
} from "@/shared/views";
import { questCards } from "./quest-cards";
import { cardTurns, RESULT_TIMELINE, REVEAL_TIMELINE } from "./timelines";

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

export type Before = Pick<
  GameView,
  "rejections" | "proposals" | "quests" | "questIndex" | "score" | "leaderId"
>;

type Opened =
  | { kind: "vote"; record: ProposalRecord }
  | {
      kind: "quest";
      index: number;
      quest: QuestView;
      cards: ReadonlyArray<QuestCard>;
      turns: ReadonlyArray<number>;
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
}

function finished(view: Pick<GameView, "quests">): number {
  return view.quests.filter(
    (q) => q.status === "success" || q.status === "fail",
  ).length;
}

function newsIn(seen: GameView, view: GameView): Open | null {
  const before: Before = seen;
  const done = finished(view);

  if (done > finished(seen)) {
    const index = done - 1;
    const quest = view.quests[index];

    if (quest) {
      const cards = questCards(view.code, index, quest);
      const turns = cardTurns(cards.length);

      return {
        kind: "quest",
        index,
        quest,
        cards,
        turns,
        before,
        clock: questClock(cards, turns, quest.status === "fail"),
        skipped: false,
      };
    }
  }

  const record = view.proposals.at(-1);

  if (view.proposals.length > seen.proposals.length && record) {
    return {
      kind: "vote",
      record,
      before,
      clock: voteClock(record.approved),
      skipped: false,
    };
  }

  return null;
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
  shown: number;
  settled: boolean;
  scored: boolean;
}

export type TableReveal = VoteReveal | QuestReveal;

export function useTableReveal(
  view: GameView,
  link: number,
): TableReveal | null {
  const still = useReducedMotion();
  const [held, setHeld] = useState<Held>(() => ({
    seen: view,
    link,
    open: null,
    queue: [],
  }));
  let current = held;

  if (held.link !== link) {
    current = { ...held, seen: view, link };
    setHeld(current);
  } else if (
    held.seen.proposals.length !== view.proposals.length ||
    finished(held.seen) !== finished(view)
  ) {
    const news = newsIn(held.seen, view);

    current = !news
      ? { ...held, seen: view }
      : held.open
        ? { ...held, seen: view, queue: [...held.queue, news] }
        : { ...held, seen: view, open: news };
    setHeld(current);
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

  if (open.kind === "vote") {
    return {
      ...base,
      kind: "vote",
      record: open.record,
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
    shown: done
      ? open.cards.length
      : open.turns.filter((turn) => turn <= reached).length,
    settled: at(RESULT_TIMELINE.outcome),
    scored: at(RESULT_TIMELINE.score),
    moving: !done && reached < RESULT_TIMELINE.end,
  };
}
