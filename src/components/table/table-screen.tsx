import { useMemo } from "react";
import { useCountCues } from "@/client/use-count-cues";
import { useTurnTitle } from "@/client/use-turn-title";
import type { GameView, PlayerId } from "@/shared/views";
import {
  joinNames,
  numberWord,
  playerName,
  playerNames,
} from "@/components/lobby/names";
import { useStagePlayers } from "@/components/stage/stage-context";
import type { SeatMark } from "@/components/stage/stage-tags";
import type { TablePlay } from "@/components/three/types";
import { turnLine, turnTitle, waitingIds, waitingLine } from "./game-words";
import { TableShell } from "./table-shell";
import { useTablePlayers } from "./use-table-players";

/** The table steps Phase 3 draws. The rest show the holding panel. */
export type TablePhase = Extract<
  GameView["phase"],
  { name: "team_building" | "team_vote" | "quest" }
>;

const STEP_LABELS: Record<TablePhase["name"], string> = {
  team_building: "Team proposal",
  team_vote: "Team vote",
  quest: "Quest cards",
};

/** The team on show: the leader's draft, the proposed team, or the quest's. */
function teamOf(phase: TablePhase): ReadonlyArray<PlayerId> {
  return phase.name === "team_building" ? phase.draftIds : phase.teamIds;
}

/** Each tag's public state: the crown, the team star, Voted or Played. */
function marksFor(
  view: GameView,
  phase: TablePhase,
): Record<PlayerId, SeatMark> {
  const team = teamOf(phase);

  return Object.fromEntries(
    view.players.map((p): [PlayerId, SeatMark] => {
      let status: SeatMark["status"];

      if (phase.name === "team_vote") {
        status = phase.votedIds.includes(p.id) ? "voted" : "waiting";
      } else if (phase.name === "quest" && phase.teamIds.includes(p.id)) {
        status = phase.playedIds.includes(p.id) ? "played" : "waiting";
      } else if (phase.name === "team_building" && p.id === view.leaderId) {
        status = "choosing";
      }

      // Away wins over a step's state: the game waits for them.
      if (!p.connected) {
        status = "away";
      }

      return [
        p.id,
        { leader: p.id === view.leaderId, chosen: team.includes(p.id), status },
      ];
    }),
  );
}

/** The step's title and one line of what is happening, in public words. */
interface StepWords {
  title: string;
  body: string;
}

function stepWords(view: GameView, phase: TablePhase): StepWords {
  const leader = playerName(view, view.leaderId);
  const youLead = view.leaderId === view.you.id;
  const quest = view.questIndex + 1;
  const team = joinNames(playerNames(view, teamOf(phase)));

  switch (phase.name) {
    case "team_building":
      return youLead
        ? {
            title: "Choose your team",
            body: `You pick ${numberWord(phase.teamSize)} players.`,
          }
        : {
            title: `${leader} is choosing`,
            body: `${leader} picks ${numberWord(phase.teamSize)} players.`,
          };
    case "team_vote":
      return {
        title: "Vote on the team",
        body: `${youLead ? "You propose" : `${leader} proposes`} ${team} for quest ${quest}.`,
      };
    case "quest":
      return phase.onTeam
        ? { title: "Play your card in secret", body: `On the quest: ${team}.` }
        : { title: "The team is choosing", body: `On the quest: ${team}.` };
  }
}

/**
 * One table step in the shell: the tags and figures, the quest track and
 * score, Vote history, the turn line, and a step panel that says what is
 * happening and who the table waits on. The step's own controls (picking,
 * voting, playing) come with Phase 3b and 3c.
 */
export function TableScreen({
  view,
  phase,
}: {
  view: GameView;
  phase: TablePhase;
}) {
  const players = useTablePlayers(view);

  useStagePlayers(players);
  // Keyed on the team's ids, not the array: each message is a new array,
  // and a new play makes the scene draw again (see useTablePlayers).
  const teamKey = teamOf(phase).join(",");
  const play = useMemo<TablePlay>(
    () => ({
      shot: "table",
      leaderId: view.leaderId,
      teamIds: teamKey ? teamKey.split(",") : [],
      cards: null,
      cardsShown: 0,
    }),
    [view.leaderId, teamKey],
  );
  const marks = marksFor(view, phase);
  const words = stepWords(view, phase);
  // The leader is waited on while choosing: on their own phone that is a
  // prompt, not "Waiting for you."
  const waiting =
    phase.name === "team_building" && view.leaderId === view.you.id
      ? `Your turn: choose ${numberWord(phase.teamSize)} players.`
      : waitingLine(view, waitingIds(view));
  const away = view.players.filter((p) => !p.connected).length;

  useCountCues(away, "away", "back");
  useTurnTitle(turnTitle(view));

  return (
    <TableShell
      step={phase.name}
      heading={{
        eyebrow: `Quest ${view.questIndex + 1} · ${STEP_LABELS[phase.name]}`,
        title: words.title,
        line: <span data-turn-line="">{turnLine(view)}</span>,
      }}
      view={view}
      players={players}
      play={play}
      marks={marks}
      peek={{ title: words.title, state: waiting || words.body }}
      panel={
        <>
          <h2 className="font-display text-xl leading-tight font-medium">
            {words.title}
          </h2>
          <p className="mt-0.5 text-base leading-snug">{words.body}</p>
        </>
      }
      actions={
        <p
          role="status"
          aria-live="polite"
          className="text-center text-base font-bold"
          data-waiting=""
        >
          {waiting}
        </p>
      }
    />
  );
}
