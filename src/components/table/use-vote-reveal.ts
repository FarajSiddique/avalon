import { useState, useSyncExternalStore } from "react";
import { noSubscription } from "@/client/no-subscription";
import { play, type CueName } from "@/client/sound";
import { useReducedMotion } from "@/client/use-reduced-motion";
import type { GameView, ProposalRecord } from "@/shared/views";
import { REVEAL_TIMELINE } from "./timelines";

interface TimedCue {
  cue: CueName;
  at: number;
}

const MARKS = [
  REVEAL_TIMELINE.turn,
  REVEAL_TIMELINE.tally,
  REVEAL_TIMELINE.pip,
  REVEAL_TIMELINE.crown,
  REVEAL_TIMELINE.end,
];

function cuesFor(approved: boolean): Array<TimedCue> {
  const opening: Array<TimedCue> = [
    { cue: "suspense", at: 0 },
    { cue: "votes-turn", at: REVEAL_TIMELINE.turn },
  ];

  return approved
    ? [...opening, { cue: "approved", at: REVEAL_TIMELINE.tally }]
    : [
        ...opening,
        { cue: "rejected", at: REVEAL_TIMELINE.tally },
        { cue: "track-advance", at: REVEAL_TIMELINE.pip },
        { cue: "crown-pass", at: REVEAL_TIMELINE.crown },
      ];
}

/**
 * One reveal's clock on this phone: a timer per mark and the cues on the
 * audio clock, from when the reveal is shown. Held as a subscription, so
 * the timers start after the commit and stop (cues too) on a skip, on
 * Continue or when the screen goes, as an effect's clean-up would.
 */
class RevealClock {
  reached = -1;

  constructor(private readonly cues: ReadonlyArray<TimedCue>) {}

  subscribe = (change: () => void): (() => void) => {
    const timers = MARKS.map((at) =>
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

interface Reveal {
  record: ProposalRecord;
  /** What the table said before this vote: held back until the turn. */
  before: Pick<GameView, "rejections" | "proposals">;
  clock: RevealClock;
  skipped: boolean;
}

interface Held {
  /** The view's `proposals.length` and `rejections` last time. */
  seen: Pick<GameView, "rejections" | "proposals">;
  /** The socket that sent it. */
  link: number;
  reveal: Reveal | null;
}

/** A vote reveal open on this phone, and where its sequence is. */
export interface VoteReveal {
  record: ProposalRecord;
  before: Pick<GameView, "rejections" | "proposals">;
  /** Every vote has turned over. */
  turned: boolean;
  /** The tally is up. */
  tallied: boolean;
  /** Rejected: the next pip is lit. */
  pipped: boolean;
  /** Rejected: the crown is with the next leader. */
  crowned: boolean;
  /** The sequence is still playing on this phone. */
  moving: boolean;
  /** The player skipped it here: what is left shows at once. */
  skipped: boolean;
  /** End the motion on this phone only. The card stays. */
  skip: () => void;
  /** Close the card ("Continue"). */
  close: () => void;
}

/**
 * The reveal layer for team votes. The room goes straight on to the next
 * step, so when `proposals` grows the latest vote is shown over that step
 * until the player presses Continue, even when the vote ends the game.
 *
 * A phone that loads after the vote has nothing to compare with and shows
 * no reveal: the first view only sets what has been seen. So does the
 * first view on a new socket (`link`, a reconnect), which may come after
 * votes the phone slept through. A card already open stays. Skip and
 * Continue stay on this phone.
 */
export function useVoteReveal(view: GameView, link: number): VoteReveal | null {
  const still = useReducedMotion();
  const [held, setHeld] = useState<Held>(() => ({
    seen: view,
    link,
    reveal: null,
  }));
  let current = held;

  if (held.link !== link) {
    current = { ...held, seen: view, link };
    setHeld(current);
  } else if (held.seen.proposals.length !== view.proposals.length) {
    // Lengths, not arrays: every message is a new array. Votes are only
    // ever added, and `rejections` changes only with a vote.
    const grew = view.proposals.length > held.seen.proposals.length;
    const record = view.proposals.at(-1);

    current = {
      seen: view,
      link,
      reveal:
        grew && record
          ? {
              record,
              before: held.seen,
              clock: new RevealClock(cuesFor(record.approved)),
              skipped: false,
            }
          : null,
    };
    setHeld(current);
  }

  const { reveal } = current;
  const reached = useSyncExternalStore(
    reveal && !reveal.skipped ? reveal.clock.subscribe : noSubscription,
    reveal ? reveal.clock.read : () => -1,
    () => -1,
  );

  if (!reveal) {
    return null;
  }

  const done = still || reveal.skipped;
  const at = (mark: number) => done || reached >= mark;

  return {
    record: reveal.record,
    before: reveal.before,
    turned: at(REVEAL_TIMELINE.turn),
    tallied: at(REVEAL_TIMELINE.tally),
    pipped: at(REVEAL_TIMELINE.pip),
    crowned: at(REVEAL_TIMELINE.crown),
    moving: !done && reached < REVEAL_TIMELINE.end,
    skipped: reveal.skipped,
    skip: () =>
      setHeld((h) =>
        h.reveal ? { ...h, reveal: { ...h.reveal, skipped: true } } : h,
      ),
    close: () => setHeld((h) => ({ ...h, reveal: null })),
  };
}
