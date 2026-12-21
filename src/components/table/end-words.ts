import { listNames } from "@/shared/copy";
import { ROLES } from "@/shared/roles";
import type { Role } from "@/shared/roles";
import type { GameView, PlayerId, WinReason } from "@/shared/views";
import type { Alignment } from "@/shared/roles";

type GameOver = Extract<GameView["phase"], { name: "game_over" }>;

type Seated = Pick<GameView, "players">;

function nameOf(view: Seated, id: PlayerId | null): string {
  return view.players.find((p) => p.id === id)?.name ?? "Unknown";
}

export function verdictTitle(winner: Alignment): string {
  return winner === "good" ? "Good wins" : "Evil wins";
}

function merlinId(phase: GameOver): PlayerId | null {
  return (
    Object.entries(phase.roles).find(([, role]) => role === "merlin")?.[0] ??
    null
  );
}

export interface Naming {
  assassinId: PlayerId | null;
  targetId: PlayerId;
}

export function namingOf(phase: GameOver): Naming | null {
  const assassinId =
    Object.entries(phase.roles).find(([, role]) => role === "assassin")?.[0] ??
    null;

  return phase.assassinTargetId
    ? { assassinId, targetId: phase.assassinTargetId }
    : null;
}

export function openingLine(view: GameView, naming: Naming): string {
  if (naming.assassinId === view.you.id) {
    return `You name ${nameOf(view, naming.targetId)}.`;
  }

  if (naming.targetId === view.you.id) {
    return "You are named.";
  }

  const assassin = naming.assassinId
    ? nameOf(view, naming.assassinId)
    : "The Assassin";

  return `${assassin} names ${nameOf(view, naming.targetId)}.`;
}

export interface EndingBeat {
  struck: boolean;
  merlin: boolean;
}

export function endingCaption(
  view: GameView,
  phase: GameOver,
  beat: EndingBeat,
): string {
  const naming = namingOf(phase);

  if (!naming) {
    return "";
  }

  if (!beat.struck) {
    return openingLine(view, naming);
  }

  if (phase.winner === "evil") {
    return merlinId(phase) === view.you.id
      ? "You are found."
      : "Merlin is found.";
  }

  if (beat.merlin) {
    const merlin = merlinId(phase);

    return merlin === view.you.id
      ? "You were Merlin."
      : `${nameOf(view, merlin)} was Merlin.`;
  }

  const named = nameOf(view, naming.targetId);

  if (naming.assassinId === view.you.id) {
    return `${named} fooled you.`;
  }

  const assassin = naming.assassinId
    ? nameOf(view, naming.assassinId)
    : "the Assassin";

  return naming.targetId === view.you.id
    ? `You fooled ${assassin}.`
    : `${named} fooled ${assassin}.`;
}

export function verdictLine(view: Seated, phase: GameOver): string {
  const reasons: Record<WinReason, () => string> = {
    merlin_survived: () =>
      `The Assassin named ${nameOf(view, phase.assassinTargetId)}. Merlin was ${nameOf(view, merlinId(phase))}, and stays hidden.`,
    merlin_assassinated: () => {
      const named = nameOf(view, phase.assassinTargetId);

      return `The Assassin named ${named}, and ${named} was Merlin.`;
    },
    three_quests_failed: () => "Three quests failed.",
    five_rejections: () => "Five teams were rejected in a row.",
  };

  return reasons[phase.reason]();
}

function yourRole(role: Role): string {
  switch (role) {
    case "merlin":
    case "percival":
    case "mordred":
    case "morgana":
    case "oberon":
      return ROLES[role].name;
    case "assassin":
      return "the Assassin";
    case "servant":
    case "minion":
      return `a ${ROLES[role].name}`;
  }
}

export function yourLine(view: GameView, phase: GameOver): string {
  const role = phase.roles[view.you.id] ?? view.you.role;

  return `You were ${yourRole(role)}. ${verdictTitle(phase.winner)}.`;
}

function named(role: Role): boolean {
  return role !== "servant" && role !== "minion";
}

export interface RoleSide {
  alignment: Alignment;
  label: string;
  players: Array<{ id: PlayerId; text: string }>;
  line: string;
}

export function rolesBySide(view: Seated, phase: GameOver): Array<RoleSide> {
  return (["good", "evil"] as const).map((alignment) => {
    const label = alignment === "good" ? "Good" : "Evil";
    const players = view.players.flatMap((p) => {
      const role = phase.roles[p.id];

      if (!role || ROLES[role].alignment !== alignment) {
        return [];
      }

      return [
        {
          id: p.id,
          text: named(role) ? `${p.name} (${ROLES[role].name})` : p.name,
        },
      ];
    });

    return {
      alignment,
      label,
      players,
      line: `${label}: ${listNames(players.map((p) => p.text))}.`,
    };
  });
}

export function hostWaitLine(view: GameView): string {
  const host = view.players.find((p) => p.isHost);

  return `Waiting for ${host?.name ?? "the host"} to take everyone back to the lobby.`;
}

export function hostResetLine(view: GameView): string {
  const host = view.players.find((p) => p.isHost);

  return `${host?.name ?? "The host"} took everyone back to the lobby.`;
}

export function nameButton(view: GameView, pickId: PlayerId | null): string {
  return pickId ? `Name ${nameOf(view, pickId)} as Merlin` : "Choose a player";
}

export function assassinationWords(assassin: boolean): {
  eyebrow: string;
  title: string;
  lead: string;
  rule: string;
  note: string;
} {
  return assassin
    ? {
        eyebrow: "For your eyes only",
        title: "Name Merlin",
        lead: "Good completed three quests.",
        rule: "Guess who Merlin is. Get it right and Evil wins.",
        note: "Talk it over with your allies on the call first. You have the final say.",
      }
    : {
        eyebrow: "The last chance",
        title: "The Assassin is choosing",
        lead: "Good completed three quests.",
        rule: "Now the Assassin gets one guess at Merlin. Name him, and Evil wins.",
        note: "Evil may now talk it over out loud. The Assassin has the final say. Good, keep a straight face.",
      };
}
