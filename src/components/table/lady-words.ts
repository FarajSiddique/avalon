import { cssVars } from "@/client/css-vars";
import type { Alignment } from "@/shared/roles";
import type { GameView, PlayerId } from "@/shared/views";

export type LadyPhase = Extract<GameView["phase"], { name: "lady" }>;

export interface LadyEntry {
  holderId: PlayerId;
  targetId: PlayerId;
}

export const LADY_TITLE = "The Lady of the Lake";
export const LADY_USES = 3;
const FIRST_QUEST = 2;

function nameOf(view: GameView, id: PlayerId): string {
  return view.players.find((p) => p.id === id)?.name ?? "Unknown";
}

function subject(view: GameView, id: PlayerId): string {
  return id === view.you.id ? "You" : nameOf(view, id);
}

function object(view: GameView, id: PlayerId): string {
  return id === view.you.id ? "you" : nameOf(view, id);
}

export function questsDone(view: Pick<GameView, "quests">): number {
  return view.quests.filter(
    (q) => q.status === "success" || q.status === "fail",
  ).length;
}

export interface LadyRow {
  id: PlayerId;
  name: string;
  reason: string | null;
}

export function ladyRows(
  view: GameView,
  phase: LadyPhase,
): ReadonlyArray<LadyRow> {
  return view.players.map((p) => {
    const own = p.id === view.you.id;

    return {
      id: p.id,
      name: own ? "You" : p.name,
      reason: phase.eligibleIds.includes(p.id)
        ? null
        : p.id === phase.holderId
          ? own
            ? "You hold the Lady"
            : `${p.name} holds the Lady`
          : "Held the Lady before. Can't be examined.",
    };
  });
}

export interface LadyTurnWords {
  eyebrow: string;
  title: string;
  body: string;
}

export function ladyTurnWords(view: GameView, phase: LadyPhase): LadyTurnWords {
  if (phase.holderId === view.you.id) {
    return {
      eyebrow: "For your eyes only",
      title: LADY_TITLE,
      body: "Choose one player. The Lady will show you if they are Good or Evil, but not their role. Then she passes to them.",
    };
  }

  const holder = nameOf(view, phase.holderId);

  return {
    eyebrow: `After quest ${questsDone(view)}`,
    title: LADY_TITLE,
    body: `${holder} holds the Lady and is choosing who to examine. Only ${holder} will see the answer.`,
  };
}

export function ladyProblemLine(problem: "refused" | "offline"): string {
  return problem === "refused"
    ? "You cannot examine that player."
    : "The table did not hear you. Hold again when you are back online.";
}

export function examineLabel(view: GameView, pickId: PlayerId | null): string {
  return pickId ? `Examine ${nameOf(view, pickId)}` : "Choose a player";
}

export interface AnswerWords {
  covered: string;
  passes: string;
}

export function answerWords(view: GameView, targetId: PlayerId): AnswerWords {
  const name = nameOf(view, targetId);

  return {
    covered: `Press and hold to see ${name}'s loyalty.`,
    passes: `The Lady passes to ${name}.`,
  };
}

export function alignmentWord(alignment: Alignment): string {
  return alignment === "good" ? "Good" : "Evil";
}

export function ladyTint(alignment: Alignment) {
  return cssVars({
    "--tint": alignment === "good" ? "var(--good)" : "var(--evil)",
  });
}

export function answerSentence(name: string, alignment: Alignment): string {
  return `${name} is ${alignmentWord(alignment)}.`;
}

export function ladyTimedOut(view: GameView, entry: LadyEntry): boolean {
  return view.timeouts.some(
    (t) =>
      t.kind === "lady" &&
      t.fromId === entry.holderId &&
      t.toId === entry.targetId,
  );
}

function examinedLine(view: GameView, entry: LadyEntry): string {
  const said = `${subject(view, entry.holderId)} examined ${object(view, entry.targetId)}`;

  return ladyTimedOut(view, entry) ? `${said}, chosen at random` : said;
}

export interface LadyLineWords {
  said: string;
  passes: string;
  yours: string | null;
}

export function ladyLineWords(
  view: GameView,
  entry: LadyEntry,
  uses: number,
): LadyLineWords {
  const knows =
    entry.holderId === view.you.id
      ? "Only you know the answer."
      : `Only ${nameOf(view, entry.holderId)} knows the answer.`;
  let yours: string | null = null;

  if (entry.targetId === view.you.id) {
    yours =
      uses >= LADY_USES
        ? "The Lady's work is done for this game."
        : "You hold the Lady now. You examine after the next quest.";
  }

  const said = ladyTimedOut(view, entry)
    ? `Time ran out: the Lady chose ${object(view, entry.targetId)} at random.`
    : `${examinedLine(view, entry)}.`;

  return {
    said,
    passes: `The Lady passes to ${object(view, entry.targetId)}. ${knows}`,
    yours,
  };
}

export interface RecordRow {
  quest: string;
  line: string;
}

export function recordRows(view: GameView): ReadonlyArray<RecordRow> {
  return view.ladyLog.map((entry, index) => ({
    quest: `After quest ${index + FIRST_QUEST}`,
    line: examinedLine(view, entry),
  }));
}

export const RECORD_EMPTY = "The Lady is used after quests 2, 3 and 4.";

export function recordSummary(view: GameView): string {
  const used = view.ladyLog.length;

  return used === 0 ? "Not used yet" : `${used} of ${LADY_USES} used`;
}

export const FINDINGS_COVERED =
  "Press and hold to see what the Lady showed you.";

export function findingsSummary(view: GameView): string {
  const count = view.you.ladyResults.length;

  return count === 1 ? "1 finding" : `${count} findings`;
}

export interface FindingRow {
  id: PlayerId;
  name: string;
  alignment: Alignment;
}

export function findingRows(view: GameView): ReadonlyArray<FindingRow> {
  return view.you.ladyResults.map((result) => ({
    id: result.playerId,
    name: nameOf(view, result.playerId),
    alignment: result.alignment,
  }));
}
