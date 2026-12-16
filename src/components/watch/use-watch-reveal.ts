import { useState, useSyncExternalStore } from "react";
import { noSubscription } from "@/client/no-subscription";
import { useReducedMotion } from "@/client/use-reduced-motion";
import { useSceneDown } from "@/components/stage/stage-context";
import type {
  PlayerId,
  ProposalRecord,
  QuestCard,
  QuestView,
  RoomCode,
  WatchGameView,
} from "@/shared/views";
import {
  endingFrame,
  RESULT_TIMELINE,
  REVEAL_TIMELINE,
  type GameOverPhase,
} from "@/components/table/timelines";
import {
  firstHeld,
  heldAfter,
  heldClosed,
  type Before,
  type WatchHeld,
} from "./watch-reveal";

interface RevealBase {
  before: Before;
  after: Before;
  moving: boolean;
}

export interface WatchVoteReveal extends RevealBase {
  kind: "vote";
  record: ProposalRecord;
  timedOut: ReadonlyArray<PlayerId>;
  turned: boolean;
  tallied: boolean;
  pipped: boolean;
  crowned: boolean;
}

export interface WatchQuestReveal extends RevealBase {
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

export interface WatchEndingReveal extends RevealBase {
  kind: "ending";
  phase: GameOverPhase;
  solid: boolean;
  struck: boolean;
  merlin: boolean;
  verdict: boolean;
  turned: boolean;
  elapsed: () => number;
}

export type WatchReveal =
  WatchVoteReveal | WatchQuestReveal | WatchEndingReveal;

const never = (): boolean => false;
const unreached = (): number => -1;
const ENDED = (): number => Infinity;

export function useWatchReveal(
  code: RoomCode,
  game: WatchGameView,
  link: number,
): WatchReveal | null {
  const still = useReducedMotion();
  const down = useSceneDown();
  const [held, setHeld] = useState<WatchHeld>(() => firstHeld(game, link));
  let current = heldAfter(held, code, game, link);

  if (current !== held) {
    setHeld(current);
  }

  const { open } = current;
  const reached = useSyncExternalStore(
    open ? open.motion.subscribe : noSubscription,
    open ? open.motion.read : unreached,
    unreached,
  );
  const over = useSyncExternalStore(
    open ? open.hold.subscribe : noSubscription,
    open ? open.hold.read : never,
    never,
  );

  if (open && over) {
    current = heldClosed(current);
    setHeld(current);
  }

  if (!current.open || current.open !== open) {
    return null;
  }

  const { news, before } = open;
  const done = still || down;
  const at = (mark: number) => done || reached >= mark;
  const base: RevealBase = {
    before,
    after: current.queue[0]?.before ?? game,
    moving: false,
  };

  if (news.kind === "ending") {
    const frame = endingFrame(news.script, done ? Infinity : reached);

    return {
      ...base,
      kind: "ending",
      phase: news.phase,
      solid: frame.solid,
      struck: frame.struck,
      merlin: frame.merlin,
      verdict: frame.verdict,
      turned: frame.turned,
      moving: !done && !frame.done,
      elapsed: done ? ENDED : (open.motion.elapsed ?? ENDED),
    };
  }

  if (news.kind === "vote") {
    return {
      ...base,
      kind: "vote",
      record: news.record,
      timedOut: news.timedOut,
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
    index: news.index,
    quest: news.quest,
    cards: news.cards,
    timedOut: news.timedOut,
    shown: done
      ? news.cards.length
      : news.turns.filter((turn) => turn <= reached).length,
    settled: at(RESULT_TIMELINE.outcome),
    scored: at(RESULT_TIMELINE.score),
    landed: at(RESULT_TIMELINE.landed),
    moving: !done && reached < RESULT_TIMELINE.end,
  };
}
