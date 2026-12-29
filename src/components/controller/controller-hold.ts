import type { Alignment } from "@/shared/roles";
import type {
  GameView,
  PlayerId,
  ProposalRecord,
  QuestView,
} from "@/shared/views";
import { leadNotice } from "@/components/table/timer-words";
import { BIG_SCREEN_REVEAL, endingScript } from "@/components/table/timelines";

export type HeldReveal = "vote" | "quest" | "ending";

export type ResultTone =
  "approve" | "reject" | "success" | "fail" | "lead" | "good" | "evil";

export interface ResultLine {
  tone: ResultTone;
  text: string;
}

export interface LadyAnswer {
  targetId: PlayerId;
  alignment: Alignment;
}

export interface ControllerHold {
  seen: GameView;
  link: number;
  until: number;
  before: GameView | null;
  reveal: HeldReveal | null;
  result: { line: ResultLine; step: string } | null;
  answer: LadyAnswer | null;
}

export interface RevealNews {
  length: number;
  reveal: HeldReveal | null;
  line: ResultLine | null;
}

export function stepKey(view: GameView): string {
  return `${view.phase.name}:${view.questIndex}:${view.proposals.length}`;
}

function finished(view: GameView): number {
  return view.quests.filter(
    (q) => q.status === "success" || q.status === "fail",
  ).length;
}

export function voteResultLine(record: ProposalRecord): ResultLine {
  const votes = Object.values(record.votes);
  const approvals = votes.filter((vote) => vote === "approve").length;
  const rejections = votes.length - approvals;

  return record.approved
    ? { tone: "approve", text: `Team approved, ${approvals} to ${rejections}` }
    : { tone: "reject", text: `Team rejected, ${approvals} to ${rejections}` };
}

export function questResultLine(quest: QuestView): ResultLine {
  const fails = quest.failCount ?? 0;
  const count =
    fails === 0 ? "no Fails" : `${fails} Fail${fails === 1 ? "" : "s"}`;

  return quest.status === "fail"
    ? { tone: "fail", text: `Quest failed, ${count}` }
    : { tone: "success", text: `Quest succeeded, ${count}` };
}

export function revealNews(seen: GameView, view: GameView): RevealNews {
  const done = finished(view);
  const quest = done > finished(seen) ? view.quests[done - 1] : undefined;
  const record =
    view.proposals.length > seen.proposals.length
      ? view.proposals.at(-1)
      : undefined;
  const lead = view.timeouts
    .slice(seen.timeouts.length)
    .findLast((timeout) => timeout.kind === "lead");
  let news: RevealNews = { length: 0, reveal: null, line: null };

  if (quest) {
    news = {
      length: BIG_SCREEN_REVEAL.quest,
      reveal: "quest",
      line: questResultLine(quest),
    };
  } else if (record) {
    news = {
      length: BIG_SCREEN_REVEAL.vote,
      reveal: "vote",
      line: voteResultLine(record),
    };
  } else if (lead) {
    news = {
      length: 0,
      reveal: null,
      line: {
        tone: "lead",
        text: leadNotice(view, lead, view.rejections).line,
      },
    };
  }

  const { phase } = view;

  if (phase.name === "game_over" && seen.phase.name !== "game_over") {
    news = {
      length: news.length + endingScript(phase).beats.end,
      reveal: "ending",
      line: news.line,
    };
  }

  return news;
}

function answerIn(seen: GameView, view: GameView): LadyAnswer | null {
  const result = view.you.ladyResults.at(-1);

  return view.you.ladyResults.length > seen.you.ladyResults.length && result
    ? { targetId: result.playerId, alignment: result.alignment }
    : null;
}

export function firstHold(view: GameView, link: number): ControllerHold {
  return {
    seen: view,
    link,
    until: 0,
    before: null,
    reveal: null,
    result: null,
    answer: null,
  };
}

export function controllerHold(
  hold: ControllerHold,
  view: GameView,
  link: number,
  arrivedAt: number,
): ControllerHold {
  if (view === hold.seen && link === hold.link) {
    return hold;
  }

  const answer = answerIn(hold.seen, view) ?? hold.answer;

  if (link !== hold.link) {
    return { ...firstHold(view, link), answer };
  }

  const news = revealNews(hold.seen, view);
  const holds = news.length > 0;

  return {
    seen: view,
    link,
    until: holds ? Math.max(hold.until, arrivedAt) + news.length : hold.until,
    before: !holds || arrivedAt < hold.until ? hold.before : hold.seen,
    reveal: holds ? news.reveal : hold.reveal,
    result: news.line ? { line: news.line, step: stepKey(view) } : hold.result,
    answer,
  };
}

export function isHolding(hold: ControllerHold, now: number): boolean {
  return now < hold.until;
}

export interface HeldStep {
  holding: boolean;
  reveal: HeldReveal | null;
  result: ResultLine | null;
}

export function stepShown(
  hold: ControllerHold,
  view: GameView,
  holding: boolean,
): HeldStep {
  return {
    holding,
    reveal: holding ? hold.reveal : null,
    result:
      !holding && hold.result?.step === stepKey(view) ? hold.result.line : null,
  };
}

export function heldStep(
  hold: ControllerHold,
  view: GameView,
  now: number,
): HeldStep {
  return stepShown(hold, view, isHolding(hold, now));
}
