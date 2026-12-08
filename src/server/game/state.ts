import type { Alignment, Role } from "@/shared/roles";
import type {
  GameSettings,
  PlayerId,
  ProposalRecord,
  QuestCard,
  Vote,
  WinReason,
} from "@/shared/views";

export interface FinishedQuest {
  team: Array<PlayerId>;
  failCount: number;
  outcome: "success" | "fail";
}

export type Phase =
  | { name: "role_reveal"; confirmedIds: Array<PlayerId> }
  | { name: "team_building"; draftIds: Array<PlayerId> }
  | {
      name: "team_vote";
      teamIds: Array<PlayerId>;
      votes: Partial<Record<PlayerId, Vote>>;
    }
  | {
      name: "quest";
      teamIds: Array<PlayerId>;
      cards: Partial<Record<PlayerId, QuestCard>>;
    }
  | { name: "lady" }
  | { name: "assassination" }
  | {
      name: "game_over";
      winner: Alignment;
      reason: WinReason;
      assassinTargetId: PlayerId | null;
    };

export interface GameState {
  playerIds: Array<PlayerId>;
  roles: Record<PlayerId, Role>;
  settings: GameSettings;
  questIndex: number;
  leaderIndex: number;
  rejections: number;
  quests: Array<FinishedQuest>;
  proposals: Array<ProposalRecord>;
  phase: Phase;
  lady: { holderId: PlayerId; pastHolderIds: Array<PlayerId> } | null;
  ladyResults: Record<PlayerId, Array<LadyResult>>;
}

export interface LadyResult {
  playerId: PlayerId;
  alignment: Alignment;
}
