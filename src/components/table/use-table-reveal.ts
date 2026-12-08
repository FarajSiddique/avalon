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

/**
 * One reveal's clock on this phone: a timer per mark and the cues on the
 * audio clock, from when the reveal is shown. Held as a subscription, so
 * the timers start after the commit and stop (cues too) on a skip, on
 * Continue or when the screen goes, as an effect's clean-up would.
 */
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

/**
 * The quest's clock: the shuffle, each card turning (a sound for its face),
 * the outcome on the moon, the score. The lead already passed when the
 * team was approved (the room passes it at every vote), so no crown flies.
 */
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

/** What the table said before the news: held back until each part lands. */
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
  /** The view as of the last vote or quest result this phone saw. */
  seen: GameView;
  /** The socket that sent it. */
  link: number;
  open: Open | null;
  /** Newer news, waiting for the open card's Continue, oldest first. */
  queue: ReadonlyArray<Open>;
}

/** How many quests have finished. Quests only ever finish in order. */
function finished(view: Pick<GameView, "quests">): number {
  return view.quests.filter(
    (q) => q.status === "success" || q.status === "fail",
  ).length;
}

/** The news in `view` since `seen`: a quest result first, then a vote. */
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

/** What every open reveal has: where its sequence is, and its buttons. */
interface RevealBase {
  before: Before;
  /**
   * What the table says once this news has landed: the view, or, while
   * newer news waits behind this card, the table as it was before that.
   */
  after: Before;
  /** The sequence is still playing on this phone. */
  moving: boolean;
  /** The player skipped it here: what is left shows at once. */
  skipped: boolean;
  /** End the motion on this phone only. The card stays. */
  skip: () => void;
  /** Close the card ("Continue"): the next news waiting, if any, opens. */
  close: () => void;
}

/** A team vote's reveal. */
export interface VoteReveal extends RevealBase {
  kind: "vote";
  record: ProposalRecord;
  /** Every vote has turned over. */
  turned: boolean;
  /** The tally is up. */
  tallied: boolean;
  /** Rejected: the next pip is lit. */
  pipped: boolean;
  /** Rejected: the crown is with the next leader. */
  crowned: boolean;
}

/** A quest's reveal. */
export interface QuestReveal extends RevealBase {
  kind: "quest";
  /** Which quest (0 to 4). */
  index: number;
  quest: QuestView;
  /** The cards as they lie, shuffled (see questCards). */
  cards: ReadonlyArray<QuestCard>;
  /** How many have turned face up, from the first. */
  shown: number;
  /** The outcome is on the moon, with its words. */
  settled: boolean;
  /** The score has rolled. */
  scored: boolean;
}

/** The reveal open on this phone. */
export type TableReveal = VoteReveal | QuestReveal;

/**
 * The reveal layer. The room goes straight on to the next step, so when a
 * vote finishes (`proposals` grows) or a quest does (one more quest has an
 * outcome), the news is shown over that step until the player presses
 * Continue, even when it ends the game. A card stays until its Continue:
 * newer news waits behind it, and the table holds back what that news
 * would give away (`after`).
 *
 * A phone that loads after the news has nothing to compare with and shows
 * no reveal: the first view only sets what has been seen. So does the
 * first view on a new socket (`link`, a reconnect), which may come after
 * news the phone slept through. Skip and Continue stay on this phone.
 */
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
    // Counts, not arrays: every message is a new array. Votes and quest
    // results are only ever added, and the rest of `Before` changes only
    // with them.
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
