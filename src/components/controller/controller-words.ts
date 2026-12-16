import { listNames } from "@/shared/copy";
import type { Alignment } from "@/shared/roles";
import type { GameView, PlayerId } from "@/shared/views";
import { playerNames } from "@/components/lobby/names";
import { verdictTitle } from "@/components/table/end-words";
import { nameFor } from "@/components/table/game-words";
import type { ResultLine } from "./controller-hold";

export const EYES_UP = "Eyes on the big screen.";

export const TABLE_HERE_LABEL = "Show the table here";

export const TABLE_HERE_NOTE =
  "For a player who cannot see the big screen. This phone shows the whole table, its reveals and its sound.";

function capitalised(line: string): string {
  return `${line.charAt(0).toUpperCase()}${line.slice(1)}`;
}

export function stepEyebrow(view: GameView): string {
  const quest = `Quest ${view.questIndex + 1}`;

  switch (view.phase.name) {
    case "role_reveal":
      return "For your eyes only";
    case "team_building":
      return `${quest} · Team proposal`;
    case "team_vote":
      return `${quest} · Team vote`;
    case "quest":
      return `${quest} · Quest cards`;
    case "lady":
      return "The Lady of the Lake";
    case "assassination":
      return "The last chance";
    case "game_over":
      return "The end of the game";
  }
}

export function choosingLine(view: GameView): string {
  return `${capitalised(nameFor(view, view.leaderId))} is choosing a team.`;
}

export function proposalLine(
  view: GameView,
  teamIds: ReadonlyArray<PlayerId>,
): string {
  const leader =
    view.leaderId === view.you.id
      ? "You propose"
      : `${nameFor(view, view.leaderId)} proposes`;
  const team = listNames(playerNames(view, teamIds));

  return `${leader} ${team} for quest ${view.questIndex + 1}.`;
}

export function winnerLine(winner: Alignment): ResultLine {
  return { tone: winner, text: verdictTitle(winner) };
}
