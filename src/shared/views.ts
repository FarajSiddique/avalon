import type { Avatar } from "./avatar";
import type { TurnTimer } from "./constants";
import type { Alignment, OptionalRole, Role } from "./roles";

export type PlayerId = string;
export type RoomCode = string;
export type ScreenId = string;

export interface GameSettings {
  optionalRoles: Array<OptionalRole>;
  ladyOfTheLake: boolean;
  turnTimer: TurnTimer;
}

export interface SeatView {
  id: PlayerId;
  name: string;
  isHost: boolean;
  connected: boolean;
  ready: boolean;
  avatar: Avatar;
}

export type StartBlocker =
  | { kind: "too_few_players"; needed: number }
  | { kind: "not_ready"; playerIds: Array<PlayerId> }
  | { kind: "disconnected"; playerIds: Array<PlayerId> }
  | { kind: "too_many_evil_roles"; allowed: number };

export interface LobbyView {
  stage: "lobby";
  code: RoomCode;
  players: Array<SeatView>;
  settings: GameSettings;
  bigScreen: boolean;
  you: { id: PlayerId; isHost: boolean; screenRequests: Array<ScreenId> };
  startBlockers: Array<StartBlocker>;
  endedEarlyBy: PlayerId | null;
}

export type Knowledge =
  | { kind: "none" }
  | { kind: "merlin"; evilIds: Array<PlayerId> }
  | { kind: "percival"; merlinCandidateIds: Array<PlayerId> }
  | { kind: "evil"; allyIds: Array<PlayerId> };

export type Vote = "approve" | "reject";
export type QuestCard = "success" | "fail";

export interface QuestView {
  teamSize: number;
  failsRequired: 1 | 2;
  status: "upcoming" | "current" | "success" | "fail";
  team?: Array<PlayerId>;
  failCount?: number;
}

export type TurnTimeout =
  | { kind: "vote"; questIndex: number; playerIds: Array<PlayerId> }
  | { kind: "quest"; questIndex: number }
  | { kind: "lead"; questIndex: number; fromId: PlayerId; toId: PlayerId }
  | { kind: "lady"; questIndex: number; fromId: PlayerId; toId: PlayerId };

export interface ProposalRecord {
  questIndex: number;
  leaderId: PlayerId;
  team: Array<PlayerId>;
  votes: Record<PlayerId, Vote>;
  approved: boolean;
}

export type WinReason =
  | "three_quests_failed"
  | "five_rejections"
  | "merlin_assassinated"
  | "merlin_survived";

export type PublicPhaseView =
  | { name: "role_reveal"; confirmedIds: Array<PlayerId> }
  | { name: "team_building"; teamSize: number; draftIds: Array<PlayerId> }
  | {
      name: "team_vote";
      teamIds: Array<PlayerId>;
      votedIds: Array<PlayerId>;
    }
  | { name: "quest"; teamIds: Array<PlayerId>; playedCount: number }
  | { name: "lady"; holderId: PlayerId; eligibleIds: Array<PlayerId> }
  | { name: "assassination" }
  | {
      name: "game_over";
      winner: Alignment;
      reason: WinReason;
      roles: Record<PlayerId, Role>;
      assassinTargetId: PlayerId | null;
    };

export type PublicPhase<N extends PublicPhaseView["name"]> = Extract<
  PublicPhaseView,
  { name: N }
>;

export type PhaseView =
  | (PublicPhase<"role_reveal"> & { youConfirmed: boolean })
  | PublicPhase<"team_building">
  | (PublicPhase<"team_vote"> & { yourVote: Vote | null })
  | (PublicPhase<"quest"> & {
      playedIds?: Array<PlayerId>;
      onTeam: boolean;
      yourCard: QuestCard | null;
    })
  | PublicPhase<"lady">
  | {
      name: "assassination";
      assassinId: PlayerId;
      candidateIds: Array<PlayerId>;
    }
  | PublicPhase<"assassination">
  | PublicPhase<"game_over">;

export interface PublicGameView {
  quests: Array<QuestView>;
  questIndex: number;
  leaderId: PlayerId;
  rejections: number;
  score: { good: number; evil: number };
  proposals: Array<ProposalRecord>;
  ladyHolderId: PlayerId | null;
  ladyLog: Array<{ holderId: PlayerId; targetId: PlayerId }>;
  turn: { endsAt: number; serverNow: number } | null;
  timeouts: Array<TurnTimeout>;
}

export interface GameView extends PublicGameView {
  stage: "game";
  code: RoomCode;
  players: Array<SeatView>;
  settings: GameSettings;
  bigScreen: boolean;
  you: {
    id: PlayerId;
    isHost: boolean;
    screenRequests: Array<ScreenId>;
    role: Role;
    alignment: Alignment;
    knowledge: Knowledge;
    ladyResults: Array<{ playerId: PlayerId; alignment: Alignment }>;
  };
  phase: PhaseView;
}

export interface WatchGameView extends PublicGameView {
  phase: PublicPhaseView;
}

interface WatchBase {
  stage: "watch";
  code: RoomCode;
  players: Array<SeatView>;
  settings: GameSettings;
}

export interface WatchLobbyView extends WatchBase {
  startBlockers: Array<StartBlocker>;
  endedEarlyBy: PlayerId | null;
  game: null;
}

export interface WatchTableView extends WatchBase {
  game: WatchGameView;
}

export type WatchView = WatchLobbyView | WatchTableView;

export type RoomView = LobbyView | GameView;

export type ServerView = RoomView | WatchView;
