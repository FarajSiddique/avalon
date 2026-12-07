/**
 * The only path from room state to the wire.
 *
 * `projectView` builds what one player may see. Nothing else in the codebase
 * is allowed to serialize a `RoomState` for a client. This is where roles,
 * unrevealed votes and quest cards are filtered per viewer: every field of a
 * `GameView` is built here from what that viewer may know, never copied
 * wholesale from the state.
 */

import {
  QUEST_COUNT,
  QUEST_TEAM_SIZES,
  failsRequired,
  isPlayerCount,
} from "@/shared/constants";
import { ROLES } from "@/shared/roles";
import type {
  GameView,
  LobbyView,
  PhaseView,
  PlayerId,
  QuestView,
  RoomView,
  SeatView,
} from "@/shared/views";
import {
  assassinationCandidates,
  ladyEligible,
  leaderId,
  teamSize,
} from "../game/engine";
import { knowledgeFor } from "../game/knowledge";
import type { GameState } from "../game/state";
import { startBlockers, type RoomState } from "./state";

function seatViews(
  state: RoomState,
  connected: ReadonlySet<PlayerId>,
): Array<SeatView> {
  return state.players.map((p) => ({
    id: p.id,
    name: p.name,
    isHost: p.id === state.hostId,
    connected: connected.has(p.id),
    ready: p.ready,
    // A copy: the stored object never goes out as is.
    avatar: { ...p.avatar },
  }));
}

/** The five quests: finished ones with their team and Fail count only. */
function questViews(game: GameState): Array<QuestView> {
  const count = game.playerIds.length;

  if (!isPlayerCount(count)) {
    throw new Error(`A game has 5 to 10 players, not ${count}`);
  }

  const over =
    game.phase.name === "game_over" || game.phase.name === "assassination";

  return Array.from({ length: QUEST_COUNT }, (_, i): QuestView => {
    const base = {
      teamSize: QUEST_TEAM_SIZES[count][i] ?? 0,
      failsRequired: failsRequired(count, i),
    };
    const done = game.quests[i];

    if (done) {
      return {
        ...base,
        status: done.outcome,
        team: [...done.team],
        failCount: done.failCount,
      };
    }

    return {
      ...base,
      status: i === game.questIndex && !over ? "current" : "upcoming",
    };
  });
}

/** The phase as this viewer may see it: who has acted, and only their own move. */
function phaseView(game: GameState, viewerId: PlayerId): PhaseView {
  const { phase } = game;

  switch (phase.name) {
    case "role_reveal": {
      return {
        name: "role_reveal",
        confirmedIds: [...phase.confirmedIds],
        youConfirmed: phase.confirmedIds.includes(viewerId),
      };
    }

    case "team_building": {
      return {
        name: "team_building",
        teamSize: teamSize(game),
        draftIds: [...phase.draftIds],
      };
    }

    case "team_vote": {
      return {
        name: "team_vote",
        teamIds: [...phase.teamIds],
        votedIds: game.playerIds.filter((id) => phase.votes[id]),
        yourVote: phase.votes[viewerId] ?? null,
      };
    }

    case "quest": {
      return {
        name: "quest",
        teamIds: [...phase.teamIds],
        playedIds: phase.teamIds.filter((id) => phase.cards[id]),
        onTeam: phase.teamIds.includes(viewerId),
        yourCard: phase.cards[viewerId] ?? null,
      };
    }

    case "lady": {
      // Who holds the Lady and who has held her are public.
      return {
        name: "lady",
        holderId: game.lady?.holderId ?? "",
        eligibleIds: ladyEligible(game),
      };
    }

    case "assassination": {
      // Who the Assassin is, and whom they may name, is the Assassin's alone:
      // both follow from roles nobody else may know.
      if (game.roles[viewerId] !== "assassin") {
        return { name: "assassination" };
      }

      return {
        name: "assassination",
        assassinId: viewerId,
        candidateIds: assassinationCandidates(game),
      };
    }

    case "game_over": {
      // The one place every role is revealed.
      return {
        name: "game_over",
        winner: phase.winner,
        reason: phase.reason,
        roles: { ...game.roles },
        assassinTargetId: phase.assassinTargetId,
      };
    }
  }
}

function gameView(
  state: RoomState,
  game: GameState,
  viewerId: PlayerId,
  connected: ReadonlySet<PlayerId>,
): GameView {
  const role = game.roles[viewerId];

  if (!role) {
    throw new Error("That player has no seat in this game.");
  }

  const seats = seatViews(state, connected);
  const outcomes = game.quests.map((q) => q.outcome);

  return {
    stage: "game",
    code: state.code,
    // In the game's seat order. Ready is always true once the game starts.
    players: game.playerIds.flatMap((id) => {
      const seat = seats.find((s) => s.id === id);

      return seat ? [{ ...seat, ready: true }] : [];
    }),
    settings: {
      optionalRoles: [...game.settings.optionalRoles],
      ladyOfTheLake: game.settings.ladyOfTheLake,
    },
    you: {
      id: viewerId,
      isHost: viewerId === state.hostId,
      role,
      alignment: ROLES[role].alignment,
      knowledge: knowledgeFor(game, viewerId),
      // Only what this viewer learned as the Lady's holder.
      ladyResults: (game.ladyResults[viewerId] ?? []).map((r) => ({ ...r })),
    },
    quests: questViews(game),
    questIndex: game.questIndex,
    leaderId: leaderId(game),
    rejections: game.rejections,
    score: {
      good: outcomes.filter((o) => o === "success").length,
      evil: outcomes.filter((o) => o === "fail").length,
    },
    phase: phaseView(game, viewerId),
    proposals: game.proposals.map((p) => ({
      ...p,
      team: [...p.team],
      votes: { ...p.votes },
    })),
    ladyHolderId: game.lady?.holderId ?? null,
    ladyLog: ladyLog(game),
  };
}

/**
 * Who examined whom, oldest first. Each holder examined the one after them,
 * so the holders in order are the log. Never the answers.
 */
function ladyLog(
  game: GameState,
): Array<{ holderId: PlayerId; targetId: PlayerId }> {
  if (!game.lady) {
    return [];
  }

  const holders = [...game.lady.pastHolderIds, game.lady.holderId];

  return holders.slice(1).map((targetId, i) => ({
    holderId: holders[i] ?? "",
    targetId,
  }));
}

/**
 * @param connected ids of the players with at least one open socket. This is
 *   live information the room object has and the stored state does not.
 */
export function projectView(
  state: RoomState,
  viewerId: PlayerId,
  connected: ReadonlySet<PlayerId>,
): RoomView {
  if (state.game) {
    return gameView(state, state.game, viewerId, connected);
  }

  const view: LobbyView = {
    stage: "lobby",
    code: state.code,
    players: seatViews(state, connected),
    settings: {
      optionalRoles: [...state.settings.optionalRoles],
      ladyOfTheLake: state.settings.ladyOfTheLake,
    },
    you: { id: viewerId, isHost: viewerId === state.hostId },
    startBlockers: startBlockers(state, connected),
  };

  return view;
}
