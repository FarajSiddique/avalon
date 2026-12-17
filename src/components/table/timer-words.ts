import { MAX_REJECTIONS, type TurnTimer } from "@/shared/constants";
import { listNames } from "@/shared/copy";
import type { GameView, PlayerId, TurnTimeout } from "@/shared/views";
import { nameFor } from "./game-words";

export const LAST_SECONDS = 10;

const SHORT: Record<NonNullable<TurnTimer>, string> = {
  30: "30s",
  60: "60s",
  90: "90s",
  120: "2 min",
};

const LONG: Record<NonNullable<TurnTimer>, string> = {
  30: "30 seconds",
  60: "60 seconds",
  90: "90 seconds",
  120: "2 minutes",
};

export const TIMER_LINE =
  "How long each leader, vote, quest card and Lady's pick gets.";

export const TIMER_RULE =
  "When time runs out, votes count as Approve, cards count as Success, the lead passes on, and the Lady examines someone at random.";

export const TIMES_UP_HINT = "Time's up. Counting…";

export function shortTimer(timer: TurnTimer): string {
  return timer === null ? "Off" : SHORT[timer];
}

export function longTimer(timer: TurnTimer): string {
  return timer === null ? "Off" : LONG[timer];
}

export function clockText(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));

  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

export type TimedStep = "team_building" | "team_vote" | "quest" | "lady";

export type TimerStage = "running" | "last" | "zero";

export function timerStage(seconds: number): TimerStage {
  if (seconds <= 0) {
    return "zero";
  }

  return seconds <= LAST_SECONDS ? "last" : "running";
}

const HURRY: Record<TimedStep, string> = {
  team_building: "choose now",
  team_vote: "vote now",
  quest: "play now",
  lady: "choose now",
};

const ANNOUNCE: Record<TimedStep, string> = {
  team_building: "to choose your team",
  team_vote: "to vote",
  quest: "to play your card",
  lady: "to choose who the Lady examines",
};

export function timerLabel(
  view: GameView,
  step: TimedStep,
  acting: boolean,
  seconds: number,
): string {
  const stage = timerStage(seconds);

  if (stage === "zero") {
    return "Time's up";
  }

  if (stage === "last") {
    return acting
      ? `Last ${LAST_SECONDS} seconds · ${HURRY[step]}`
      : `Last ${LAST_SECONDS} seconds`;
  }

  switch (step) {
    case "team_building":
      return acting
        ? "left to choose your team"
        : `for ${nameFor(view, view.leaderId)} to choose a team`;
    case "team_vote":
      return acting ? "left to vote" : "until votes close";
    case "quest":
      return acting ? "left to play your card" : "until the quest closes";
    case "lady":
      return acting
        ? "left to choose who to examine"
        : `for ${nameFor(view, view.ladyHolderId ?? "")} to use the Lady`;
  }
}

export function announceLine(step: TimedStep, acting: boolean): string {
  return acting
    ? `${LAST_SECONDS} seconds left ${ANNOUNCE[step]}.`
    : `${LAST_SECONDS} seconds left.`;
}

export function countdownTitle(
  title: string | null,
  seconds: number | null,
): string | null {
  if (title === null || seconds === null || timerStage(seconds) !== "last") {
    return title;
  }

  return `${clockText(seconds)} · ${title}`;
}

function capitalised(line: string): string {
  return `${line.charAt(0).toUpperCase()}${line.slice(1)}`;
}

export function timedOutNames(
  view: GameView,
  ids: ReadonlyArray<PlayerId>,
): string {
  const you = ids.includes(view.you.id) ? ["you"] : [];
  const others = view.players
    .filter((p) => p.id !== view.you.id && ids.includes(p.id))
    .map((p) => p.name);

  return listNames([...you, ...others]);
}

export function voteTimeoutLine(
  view: GameView,
  ids: ReadonlyArray<PlayerId>,
): string {
  return `Time ran out: ${timedOutNames(view, ids)} counted as Approve.`;
}

export const QUEST_TIMEOUT_LINE =
  "Time ran out: the quest cards not played counted as Success.";

export interface LeadNotice {
  line: string;
  rejection: string;
}

export function leadNotice(
  view: GameView,
  timeout: Extract<TurnTimeout, { kind: "lead" }>,
  rejections: number,
): LeadNotice {
  const from =
    timeout.fromId === view.you.id
      ? "your"
      : `${nameFor(view, timeout.fromId)}'s`;

  return {
    line: `Time ran out: ${from} lead passed to ${nameFor(view, timeout.toId)}.`,
    rejection:
      rejections >= MAX_REJECTIONS
        ? "That was the fifth rejection."
        : `That counts as a rejection (${rejections} of ${MAX_REJECTIONS}).`,
  };
}

export function leadHistoryLine(view: GameView, fromId: PlayerId): string {
  return `${capitalised(nameFor(view, fromId))} ran out of time · counted as rejected`;
}

export function cardsPlayedLine(played: number, size: number): string {
  return `${played} of ${size} cards played`;
}

export function cardsWaitingLine(left: number): string {
  if (left <= 0) {
    return "";
  }

  return `Waiting for ${left} card${left === 1 ? "" : "s"}.`;
}
