/**
 * The game's state. Plain JSON, so the room object stores it as it is and
 * `projectView` reads it. Never sent to a client.
 *
 * The Lady of the Lake (Phase 5) adds its own fields and phase later.
 */

import type { Alignment, Role } from "@/shared/roles";
import type {
  GameSettings,
  PlayerId,
  ProposalRecord,
  QuestCard,
  Vote,
  WinReason,
} from "@/shared/views";

/** A quest that is over. Only the Fail count is kept, never who played what. */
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
  | { name: "assassination" }
  | {
      name: "game_over";
      winner: Alignment;
      reason: WinReason;
      assassinTargetId: PlayerId | null;
    };

export interface GameState {
  /** Seat order, fixed at start. */
  playerIds: Array<PlayerId>;
  roles: Record<PlayerId, Role>;
  settings: GameSettings;
  /** 0 to 4. */
  questIndex: number;
  /** Index into `playerIds`. */
  leaderIndex: number;
  /** Rejected proposals in a row, for the current quest. */
  rejections: number;
  quests: Array<FinishedQuest>;
  /** Finished votes, oldest first, with every vote. */
  proposals: Array<ProposalRecord>;
  phase: Phase;
}
