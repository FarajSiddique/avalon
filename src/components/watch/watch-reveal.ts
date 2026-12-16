import { noop } from "@/client/no-subscription";
import type {
  PlayerId,
  ProposalRecord,
  QuestCard,
  QuestView,
  RoomCode,
  WatchGameView,
} from "@/shared/views";
import { questCards } from "@/components/table/quest-cards";
import {
  BIG_SCREEN_REVEAL,
  cardTurns,
  endingScript,
  type EndingScript,
  type GameOverPhase,
} from "@/components/table/timelines";
import {
  EndingClock,
  questClock,
  voteClock,
} from "@/components/table/use-table-reveal";

export type BigScreenReveal = "vote" | "quest" | "ending";

export type WatchNews =
  | { kind: "vote"; record: ProposalRecord; timedOut: ReadonlyArray<PlayerId> }
  | {
      kind: "quest";
      index: number;
      quest: QuestView;
      cards: ReadonlyArray<QuestCard>;
      turns: ReadonlyArray<number>;
      timedOut: boolean;
    }
  | { kind: "ending"; phase: GameOverPhase; script: EndingScript };

export type Before = Pick<
  WatchGameView,
  "rejections" | "proposals" | "quests" | "questIndex" | "score" | "leaderId"
>;

export interface MotionClock {
  subscribe: (change: () => void) => () => void;
  read: () => number;
  elapsed?: () => number;
}

export interface HoldHost {
  now: () => number;
  wait: (run: () => void, ms: number) => () => void;
}

const pageHost: HoldHost = {
  now: () => performance.now(),
  wait: (run, ms) => {
    const timer = window.setTimeout(run, ms);

    return () => window.clearTimeout(timer);
  },
};

export class HoldClock {
  private start: number | null = null;
  private over = false;

  constructor(
    readonly length: number,
    private readonly host: HoldHost = pageHost,
  ) {}

  subscribe = (change: () => void): (() => void) => {
    const { host } = this;

    this.start ??= host.now();
    const left = this.start + this.length - host.now();

    if (this.over) {
      return noop;
    }

    if (left <= 0) {
      this.over = true;
      change();

      return noop;
    }

    return host.wait(() => {
      this.over = true;
      change();
    }, left);
  };

  read = (): boolean => this.over;

  until = (): number | null =>
    this.start === null ? null : this.start + this.length;
}

export interface Shown {
  news: WatchNews;
  before: Before;
  motion: MotionClock;
  hold: HoldClock;
}

export interface WatchHeld {
  seen: WatchGameView;
  link: number;
  open: Shown | null;
  queue: ReadonlyArray<Shown>;
}

export function holdFor(news: WatchNews): number {
  switch (news.kind) {
    case "vote":
      return BIG_SCREEN_REVEAL.vote;
    case "quest":
      return BIG_SCREEN_REVEAL.quest;
    case "ending":
      return news.script.beats.end;
  }
}

function motionFor(news: WatchNews): MotionClock {
  switch (news.kind) {
    case "vote":
      return voteClock(news.record.approved);
    case "quest":
      return questClock(news.cards, news.turns, news.quest.status === "fail");
    case "ending":
      return new EndingClock(news.script);
  }
}

export type Clocks = (news: WatchNews) => {
  motion: MotionClock;
  hold: HoldClock;
};

const pageClocks: Clocks = (news) => ({
  motion: motionFor(news),
  hold: new HoldClock(holdFor(news)),
});

export function finished(view: Pick<WatchGameView, "quests">): number {
  return view.quests.filter(
    (q) => q.status === "success" || q.status === "fail",
  ).length;
}

function ended(seen: WatchGameView, game: WatchGameView): boolean {
  return seen.phase.name !== "game_over" && game.phase.name === "game_over";
}

export function newsIn(
  code: RoomCode,
  seen: WatchGameView,
  game: WatchGameView,
): Array<WatchNews> {
  const done = finished(game);
  const news: Array<WatchNews> = [];
  const record = game.proposals.at(-1);
  const quest = done > finished(seen) ? game.quests[done - 1] : undefined;
  const fresh = game.timeouts.slice(seen.timeouts.length);

  if (quest) {
    const index = done - 1;
    const cards = questCards(code, index, quest);

    news.push({
      kind: "quest",
      index,
      quest,
      cards,
      turns: cardTurns(cards.length),
      timedOut: fresh.some((t) => t.kind === "quest"),
    });
  } else if (game.proposals.length > seen.proposals.length && record) {
    news.push({
      kind: "vote",
      record,
      timedOut: fresh.flatMap((t) => (t.kind === "vote" ? t.playerIds : [])),
    });
  }

  const { phase } = game;

  if (phase.name === "game_over" && ended(seen, game)) {
    news.push({ kind: "ending", phase, script: endingScript(phase) });
  }

  return news;
}

export function firstHeld(game: WatchGameView, link: number): WatchHeld {
  return { seen: game, link, open: null, queue: [] };
}

function changed(seen: WatchGameView, game: WatchGameView): boolean {
  return (
    seen.proposals.length !== game.proposals.length ||
    finished(seen) !== finished(game) ||
    ended(seen, game)
  );
}

export function heldAfter(
  held: WatchHeld,
  code: RoomCode,
  game: WatchGameView,
  link: number,
  clocks: Clocks = pageClocks,
): WatchHeld {
  if (held.link !== link) {
    const playing =
      held.open?.news.kind === "ending" &&
      held.seen.phase.name === "game_over" &&
      game.phase.name === "game_over";

    return {
      seen: game,
      link,
      open: playing ? held.open : null,
      queue: [],
    };
  }

  if (held.open?.news.kind === "ending" && game.phase.name !== "game_over") {
    return { seen: game, link, open: null, queue: [] };
  }

  if (!changed(held.seen, game)) {
    return held;
  }

  const over = ended(held.seen, game);
  const stale = (shown: Shown | null) => over && shown?.news.kind === "quest";
  const queue = [
    ...held.queue.filter((shown) => !stale(shown)),
    ...newsIn(code, held.seen, game).map((news) => ({
      news,
      before: held.seen,
      ...clocks(news),
    })),
  ];
  const open = (stale(held.open) ? null : held.open) ?? queue.shift() ?? null;

  return { seen: game, link, open, queue };
}

export function heldClosed(held: WatchHeld): WatchHeld {
  return { ...held, open: held.queue[0] ?? null, queue: held.queue.slice(1) };
}

export function revealKind(held: WatchHeld): BigScreenReveal | null {
  return held.open?.news.kind ?? null;
}
