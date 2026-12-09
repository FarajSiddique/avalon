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
  turnDeadline,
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
    avatar: { ...p.avatar },
  }));
}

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

function turnView(game: GameState, now: number): GameView["turn"] {
  const endsAt = turnDeadline(game);

  return endsAt === null ? null : { endsAt, serverNow: now };
}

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
      const played = phase.teamIds.filter((id) => phase.cards[id]);

      const view: Extract<PhaseView, { name: "quest" }> = {
        name: "quest",
        teamIds: [...phase.teamIds],
        playedCount: played.length,
        onTeam: phase.teamIds.includes(viewerId),
        yourCard: phase.cards[viewerId] ?? null,
      };

      if (game.settings.turnTimer === null) {
        view.playedIds = played;
      }

      return view;
    }

    case "lady": {
      return {
        name: "lady",
        holderId: game.lady?.holderId ?? "",
        eligibleIds: ladyEligible(game),
      };
    }

    case "assassination": {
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
  now: number,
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
    players: game.playerIds.flatMap((id) => {
      const seat = seats.find((s) => s.id === id);

      return seat ? [{ ...seat, ready: true }] : [];
    }),
    settings: {
      optionalRoles: [...game.settings.optionalRoles],
      ladyOfTheLake: game.settings.ladyOfTheLake,
      turnTimer: game.settings.turnTimer,
    },
    you: {
      id: viewerId,
      isHost: viewerId === state.hostId,
      role,
      alignment: ROLES[role].alignment,
      knowledge: knowledgeFor(game, viewerId),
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
    timeouts: game.timeouts.map((t) =>
      t.kind === "vote" ? { ...t, playerIds: [...t.playerIds] } : { ...t },
    ),
    turn: turnView(game, now),
  };
}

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

export function projectView(
  state: RoomState,
  viewerId: PlayerId,
  connected: ReadonlySet<PlayerId>,
  now: number,
): RoomView {
  if (state.game) {
    return gameView(state, state.game, viewerId, connected, now);
  }

  const view: LobbyView = {
    stage: "lobby",
    code: state.code,
    players: seatViews(state, connected),
    settings: {
      optionalRoles: [...state.settings.optionalRoles],
      ladyOfTheLake: state.settings.ladyOfTheLake,
      turnTimer: state.settings.turnTimer,
    },
    you: { id: viewerId, isHost: viewerId === state.hostId },
    startBlockers: startBlockers(state, connected),
  };

  return view;
}
