import { MAX_REJECTIONS } from "@/shared/constants";
import { listNames } from "@/shared/copy";
import type {
  PlayerId,
  SeatView,
  TurnTimeout,
  WatchGameView,
  WatchTableView,
} from "@/shared/views";
import { numberWord } from "@/components/lobby/names";
import { assassinationWords, namingOf } from "@/components/table/end-words";
import { LADY_TITLE, questsDone } from "@/components/table/lady-words";
import {
  cardsPlayedLine,
  cardsWaitingLine,
  LAST_SECONDS,
  timerStage,
  type TimedStep,
} from "@/components/table/timer-words";
import type { GameOverPhase } from "@/components/table/timelines";

export interface Seated {
  readonly players: ReadonlyArray<Pick<SeatView, "id" | "name" | "connected">>;
}

export type LeadTimeout = Extract<TurnTimeout, { kind: "lead" }>;

export function nameOf(seated: Seated, id: PlayerId | null): string {
  return seated.players.find((p) => p.id === id)?.name ?? "Unknown";
}

function namesOf(seated: Seated, ids: ReadonlyArray<PlayerId>): string {
  return listNames(ids.map((id) => nameOf(seated, id)));
}

export function waitingLine(
  seated: Seated,
  ids: ReadonlyArray<PlayerId>,
): string {
  const names = seated.players
    .filter((p) => ids.includes(p.id))
    .map((p) => (p.connected ? p.name : `${p.name} (away)`));

  return names.length > 0 ? `Waiting for ${listNames(names)}.` : "";
}

export const LOOK_AT_PHONE = "Look at your phone.";

export const ASSASSIN_CHOOSING = "The Assassin is choosing.";

export function readyLine(ready: number, total: number): string {
  return `${ready} of ${total} ready`;
}

export function votedLine(voted: number, total: number): string {
  return `${voted} of ${total} have voted.`;
}

export function choosingTitle(
  seated: Seated,
  leaderId: PlayerId,
  size: number,
): string {
  return `${nameOf(seated, leaderId)} is choosing a team of ${size}.`;
}

export function draftLine(seated: Seated, ids: ReadonlyArray<PlayerId>) {
  return ids.length === 0
    ? "Nobody chosen yet."
    : `Chosen so far: ${namesOf(seated, ids)}.`;
}

export function ladyChoosingLine(seated: Seated, holderId: PlayerId): string {
  return `${nameOf(seated, holderId)} holds the Lady of the Lake and is choosing who to examine.`;
}

export interface LadyEntry {
  holderId: PlayerId;
  targetId: PlayerId;
}

export function ladyNoticeLine(seated: Seated, entry: LadyEntry): string {
  const holder = nameOf(seated, entry.holderId);

  return `${holder} examined ${nameOf(seated, entry.targetId)}. Only ${holder} knows the answer.`;
}

export function ladyPassLine(seated: Seated, entry: LadyEntry): string {
  return `The Lady passes to ${nameOf(seated, entry.targetId)}.`;
}

const FIRST_LADY_QUEST = 2;

export function ladyNotice(game: WatchGameView): LadyEntry | null {
  const entry = game.ladyLog.at(-1);

  if (
    !entry ||
    game.phase.name !== "team_building" ||
    game.questIndex !== game.ladyLog.length + FIRST_LADY_QUEST - 1 ||
    game.proposals.some((p) => p.questIndex === game.questIndex)
  ) {
    return null;
  }

  return entry;
}

export function leadNotice(game: WatchGameView): LeadTimeout | null {
  const last = game.timeouts.at(-1);
  const { phase } = game;
  const leading =
    phase.name === "team_building" ||
    (phase.name === "game_over" && phase.reason === "five_rejections");

  return last?.kind === "lead" &&
    leading &&
    last.questIndex === game.questIndex &&
    last.toId === game.leaderId
    ? last
    : null;
}

export interface NoticeWords {
  line: string;
  detail: string;
}

export function leadNoticeWords(
  seated: Seated,
  timeout: LeadTimeout,
  rejections: number,
): NoticeWords {
  return {
    line: `Time ran out: ${nameOf(seated, timeout.fromId)}'s lead passed to ${nameOf(seated, timeout.toId)}.`,
    detail:
      rejections >= MAX_REJECTIONS
        ? "That was the fifth rejection."
        : `That counts as a rejection (${rejections} of ${MAX_REJECTIONS}).`,
  };
}

export function voteTimeoutLine(
  seated: Seated,
  ids: ReadonlyArray<PlayerId>,
): string {
  const names = seated.players
    .filter((p) => ids.includes(p.id))
    .map((p) => p.name);

  return `Time ran out: ${listNames(names)} counted as Approve.`;
}

export function rejectedLine(
  seated: Seated,
  after: { leaderId: PlayerId; rejections: number },
): string {
  if (after.rejections >= MAX_REJECTIONS) {
    const count = numberWord(MAX_REJECTIONS);

    return `${count.charAt(0).toUpperCase()}${count.slice(1)} teams rejected in a row.`;
  }

  return `The crown passes to ${nameOf(seated, after.leaderId)}. Rejected ${after.rejections} of ${MAX_REJECTIONS}.`;
}

export function watchTimerLabel(
  seated: Seated,
  step: Exclude<TimedStep, "lady">,
  leaderId: PlayerId,
  seconds: number,
): string {
  const stage = timerStage(seconds);

  if (stage === "zero") {
    return "Time's up";
  }

  if (stage === "last") {
    return `Last ${LAST_SECONDS} seconds`;
  }

  switch (step) {
    case "team_building":
      return `for ${nameOf(seated, leaderId)} to choose a team`;
    case "team_vote":
      return "until votes close";
    case "quest":
      return "until the quest closes";
  }
}

export function nextLeaders(seated: Seated, leaderId: PlayerId): string {
  const at = seated.players.findIndex((p) => p.id === leaderId);
  const count = seated.players.length;

  if (at === -1) {
    return "";
  }

  const next = [1, 2].flatMap((step) =>
    step < count
      ? [seated.players[(at + step) % count]?.name ?? "Unknown"]
      : [],
  );
  const lead = `${nameOf(seated, leaderId)} leads.`;

  return next.length > 0 ? `${lead} Next: ${next.join(", then ")}.` : lead;
}

export interface StepLine {
  text: string;
  strong?: boolean;
  muted?: boolean;
  key: string;
}

export interface StepWords {
  eyebrow: string;
  title: string;
  lead: string;
  lines: ReadonlyArray<StepLine>;
}

const STEP_LABELS = {
  team_building: "Team proposal",
  team_vote: "Team vote",
  quest: "Quest cards",
} as const;

function line(
  key: string,
  text: string,
  style: { strong?: boolean; muted?: boolean } = {},
): Array<StepLine> {
  return text ? [{ key, text, ...style }] : [];
}

export function stepWords(view: WatchTableView): StepWords {
  const { game } = view;
  const { phase } = game;
  const seats = view.players.map((p) => p.id);
  const quest = `Quest ${game.questIndex + 1}`;
  const lead = nextLeaders(view, game.leaderId);

  switch (phase.name) {
    case "role_reveal":
      return {
        eyebrow: "The game begins",
        title: LOOK_AT_PHONE,
        lead: "Each player holds their phone to see their role, in secret.",
        lines: [
          ...line(
            "ready",
            readyLine(phase.confirmedIds.length, view.players.length),
            { strong: true },
          ),
          ...line(
            "waiting",
            waitingLine(
              view,
              seats.filter((id) => !phase.confirmedIds.includes(id)),
            ),
          ),
        ],
      };
    case "team_building":
      return {
        eyebrow: `${quest} · ${STEP_LABELS.team_building}`,
        title: choosingTitle(view, game.leaderId, phase.teamSize),
        lead,
        lines: [
          ...line("draft", draftLine(view, phase.draftIds)),
          ...line(
            "count",
            `${phase.draftIds.length} of ${phase.teamSize} chosen`,
            { strong: true },
          ),
          ...line("waiting", waitingLine(view, [game.leaderId])),
        ],
      };
    case "team_vote":
      return {
        eyebrow: `${quest} · ${STEP_LABELS.team_vote}`,
        title: "Everyone votes on the team.",
        lead,
        lines: [
          ...line(
            "team",
            `${nameOf(view, game.leaderId)} proposes ${namesOf(view, phase.teamIds)} for quest ${game.questIndex + 1}.`,
          ),
          ...line(
            "count",
            votedLine(phase.votedIds.length, view.players.length),
            { strong: true },
          ),
          ...line(
            "waiting",
            waitingLine(
              view,
              seats.filter((id) => !phase.votedIds.includes(id)),
            ),
          ),
          ...line(
            "rule",
            "Votes stay hidden until everyone has voted, then all show at once.",
            { muted: true },
          ),
        ],
      };
    case "quest":
      return {
        eyebrow: `${quest} · ${STEP_LABELS.quest}`,
        title: "The team is on the quest.",
        lead,
        lines: [
          ...line("team", `On the quest: ${namesOf(view, phase.teamIds)}.`),
          ...line(
            "count",
            cardsPlayedLine(phase.playedCount, phase.teamIds.length),
            { strong: true },
          ),
          ...line(
            "waiting",
            cardsWaitingLine(phase.teamIds.length - phase.playedCount),
          ),
          ...line(
            "rule",
            "The cards are shuffled before they turn, so nobody learns whose was whose.",
            { muted: true },
          ),
        ],
      };
    case "lady":
      return {
        eyebrow: `After quest ${questsDone(game)}`,
        title: LADY_TITLE,
        lead,
        lines: [
          ...line("choosing", ladyChoosingLine(view, phase.holderId), {
            strong: true,
          }),
          ...line(
            "answer",
            `Only ${nameOf(view, phase.holderId)} will see the answer.`,
          ),
          ...line("waiting", waitingLine(view, [phase.holderId])),
        ],
      };

    case "assassination": {
      const words = assassinationWords(false);

      return {
        eyebrow: words.eyebrow,
        title: ASSASSIN_CHOOSING,
        lead: words.lead,
        lines: [
          ...line("rule", words.rule, { strong: true }),
          ...line("note", words.note, { muted: true }),
        ],
      };
    }

    case "game_over":
      return {
        eyebrow: "The end of the game",
        title: "The game is over",
        lead: "",
        lines: [],
      };
  }
}

function merlinOf(phase: GameOverPhase): PlayerId | null {
  return (
    Object.entries(phase.roles).find(([, role]) => role === "merlin")?.[0] ??
    null
  );
}

export function endingLine(
  seated: Seated,
  phase: GameOverPhase,
  beat: { struck: boolean; merlin: boolean },
): string {
  const naming = namingOf(phase);

  if (!naming) {
    return "";
  }

  const assassin = naming.assassinId
    ? nameOf(seated, naming.assassinId)
    : "The Assassin";
  const named = nameOf(seated, naming.targetId);

  if (!beat.struck) {
    return `${assassin} names ${named}.`;
  }

  if (phase.winner === "evil") {
    return "Merlin is found.";
  }

  if (beat.merlin) {
    return `${nameOf(seated, merlinOf(phase))} was Merlin.`;
  }

  return `${named} fooled ${naming.assassinId ? assassin : "the Assassin"}.`;
}
