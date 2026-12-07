/**
 * The game's state. Plain JSON, so the room object stores it as it is and
 * `projectView` reads it. Never sent to a client.
 *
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
  /** The Lady of the Lake's holder examines one player. */
  | { name: "lady" }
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
  /**
   * The Lady of the Lake, or null when the rule is off. `pastHolderIds` are
   * the earlier holders, oldest first, not the current one. Each holder
   * examined the next, so the holders in order are also the log of who
   * examined whom.
   */
  lady: { holderId: PlayerId; pastHolderIds: Array<PlayerId> } | null;
  /** What each holder learned, by holder: alignments only, never roles. */
  ladyResults: Record<PlayerId, Array<LadyResult>>;
}

export interface LadyResult {
  playerId: PlayerId;
  alignment: Alignment;
}
