import {
  QUEST_COUNT,
  QUEST_TEAM_SIZES,
  failsRequired,
  isPlayerCount,
} from "@/shared/constants";
import { ROLES } from "@/shared/roles";
import type {
  GameSettings,
  GameView,
  LobbyView,
  PhaseView,
  PlayerId,
  PublicGameView,
  PublicPhase,
  PublicPhaseView,
  QuestView,
  RoomView,
  ScreenId,
  SeatView,
  WatchView,
} from "@/shared/views";
import {
  assassinationCandidates,
  ladyEligible,
  leaderId,
  teamSize,
  turnDeadline,
} from "../game/engine";
import { knowledgeFor } from "../game/knowledge";
import type { GameState, Phase } from "../game/state";
import { startBlockers, type RoomState } from "./state";

export interface LiveScreens {
  bigScreen: boolean;
  screenRequests: ReadonlyArray<ScreenId>;
}

type GamePhase<N extends Phase["name"]> = Extract<Phase, { name: N }>;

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

function departedViews(state: RoomState): Array<SeatView> {
  return state.departed.map((seat) => ({
    id: seat.id,
    name: seat.name,
    isHost: false,
    connected: false,
    ready: false,
    avatar: { ...seat.avatar },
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

function roleRevealView(
  phase: GamePhase<"role_reveal">,
): PublicPhase<"role_reveal"> {
  return { name: "role_reveal", confirmedIds: [...phase.confirmedIds] };
}

function teamBuildingView(
  game: GameState,
  phase: GamePhase<"team_building">,
): PublicPhase<"team_building"> {
  return {
    name: "team_building",
    teamSize: teamSize(game),
    draftIds: [...phase.draftIds],
  };
}

function teamVoteView(
  game: GameState,
  phase: GamePhase<"team_vote">,
): PublicPhase<"team_vote"> {
  return {
    name: "team_vote",
    teamIds: [...phase.teamIds],
    votedIds: game.playerIds.filter((id) => phase.votes[id]),
  };
}

function playedIds(phase: GamePhase<"quest">): Array<PlayerId> {
  return phase.teamIds.filter((id) => phase.cards[id]);
}

function questView(phase: GamePhase<"quest">): PublicPhase<"quest"> {
  return {
    name: "quest",
    teamIds: [...phase.teamIds],
    playedCount: playedIds(phase).length,
  };
}

function ladyView(game: GameState): PublicPhase<"lady"> {
  return {
    name: "lady",
    holderId: game.lady?.holderId ?? "",
    eligibleIds: ladyEligible(game),
  };
}

function gameOverView(
  game: GameState,
  phase: GamePhase<"game_over">,
): PublicPhase<"game_over"> {
  return {
    name: "game_over",
    winner: phase.winner,
    reason: phase.reason,
    roles: { ...game.roles },
    assassinTargetId: phase.assassinTargetId,
  };
}

function publicPhaseView(game: GameState): PublicPhaseView {
  const { phase } = game;

  switch (phase.name) {
    case "role_reveal":
      return roleRevealView(phase);
    case "team_building":
      return teamBuildingView(game, phase);
    case "team_vote":
      return teamVoteView(game, phase);
    case "quest":
      return questView(phase);
    case "lady":
      return ladyView(game);
    case "assassination":
      return { name: "assassination" };
    case "game_over":
      return gameOverView(game, phase);
  }
}

function phaseView(game: GameState, viewerId: PlayerId): PhaseView {
  const { phase } = game;

  switch (phase.name) {
    case "role_reveal": {
      return {
        ...roleRevealView(phase),
        youConfirmed: phase.confirmedIds.includes(viewerId),
      };
    }

    case "team_building":
      return teamBuildingView(game, phase);

    case "team_vote": {
      return {
        ...teamVoteView(game, phase),
        yourVote: phase.votes[viewerId] ?? null,
      };
    }

    case "quest": {
      const view: Extract<PhaseView, { name: "quest" }> = {
        ...questView(phase),
        onTeam: phase.teamIds.includes(viewerId),
        yourCard: phase.cards[viewerId] ?? null,
      };

      if (game.settings.turnTimer === null) {
        view.playedIds = playedIds(phase);
      }

      return view;
    }

    case "lady":
      return ladyView(game);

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

    case "game_over":
      return gameOverView(game, phase);
  }
}

function settingsView(settings: GameSettings): GameSettings {
  return {
    optionalRoles: [...settings.optionalRoles],
    ladyOfTheLake: settings.ladyOfTheLake,
    turnTimer: settings.turnTimer,
  };
}

function gameSeats(
  state: RoomState,
  game: GameState,
  connected: ReadonlySet<PlayerId>,
): Array<SeatView> {
  const seats = [...seatViews(state, connected), ...departedViews(state)];

  return game.playerIds.flatMap((id) => {
    const seat = seats.find((s) => s.id === id);

    return seat ? [{ ...seat, ready: true }] : [];
  });
}

function publicGameView(game: GameState, now: number): PublicGameView {
  const outcomes = game.quests.map((q) => q.outcome);

  return {
    quests: questViews(game),
    questIndex: game.questIndex,
    leaderId: leaderId(game),
    rejections: game.rejections,
    score: {
      good: outcomes.filter((o) => o === "success").length,
      evil: outcomes.filter((o) => o === "fail").length,
    },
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

function screenRequestsFor(
  state: RoomState,
  viewerId: PlayerId,
  live: LiveScreens,
): Array<ScreenId> {
  return viewerId === state.hostId ? [...live.screenRequests] : [];
}

function gameView(
  state: RoomState,
  game: GameState,
  viewerId: PlayerId,
  connected: ReadonlySet<PlayerId>,
  now: number,
  live: LiveScreens,
): GameView {
  const role = game.roles[viewerId];

  if (!role) {
    throw new Error("That player has no seat in this game.");
  }

  return {
    stage: "game",
    code: state.code,
    players: gameSeats(state, game, connected),
    settings: settingsView(game.settings),
    bigScreen: live.bigScreen,
    you: {
      id: viewerId,
      isHost: viewerId === state.hostId,
      screenRequests: screenRequestsFor(state, viewerId, live),
      role,
      alignment: ROLES[role].alignment,
      knowledge: knowledgeFor(game, viewerId),
      ladyResults: (game.ladyResults[viewerId] ?? []).map((r) => ({ ...r })),
    },
    ...publicGameView(game, now),
    phase: phaseView(game, viewerId),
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
  live: LiveScreens,
): RoomView {
  if (state.game) {
    return gameView(state, state.game, viewerId, connected, now, live);
  }

  const view: LobbyView = {
    stage: "lobby",
    code: state.code,
    players: seatViews(state, connected),
    settings: settingsView(state.settings),
    bigScreen: live.bigScreen,
    you: {
      id: viewerId,
      isHost: viewerId === state.hostId,
      screenRequests: screenRequestsFor(state, viewerId, live),
    },
    startBlockers: startBlockers(state, connected),
    endedEarlyBy: state.endedEarlyBy,
  };

  return view;
}

export function projectWatchView(
  state: RoomState,
  connected: ReadonlySet<PlayerId>,
  now: number,
): WatchView {
  const { game } = state;

  if (!game) {
    return {
      stage: "watch",
      code: state.code,
      players: seatViews(state, connected),
      settings: settingsView(state.settings),
      startBlockers: startBlockers(state, connected),
      endedEarlyBy: state.endedEarlyBy,
      game: null,
    };
  }

  return {
    stage: "watch",
    code: state.code,
    players: gameSeats(state, game, connected),
    settings: settingsView(game.settings),
    game: { ...publicGameView(game, now), phase: publicPhaseView(game) },
  };
}
