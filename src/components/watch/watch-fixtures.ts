import { DEFAULT_AVATAR } from "@/shared/avatar";
import type {
  ProposalRecord,
  PublicPhaseView,
  QuestView,
  SeatView,
  TurnTimeout,
  WatchGameView,
  WatchTableView,
} from "@/shared/views";

export const NAMES = ["Wren", "Kay", "Ansel", "Bram", "Cora"];

export function seat(name: string, connected = true): SeatView {
  return {
    id: name.toLowerCase(),
    name,
    isHost: name === "Wren",
    connected,
    ready: true,
    avatar: DEFAULT_AVATAR,
  };
}

export const SEATS: ReadonlyArray<SeatView> = NAMES.map((name) => seat(name));

export function quests(
  done: ReadonlyArray<"success" | "fail">,
): Array<QuestView> {
  const sizes = [2, 3, 2, 3, 3];

  return sizes.map((teamSize, index) => {
    const status = done[index];

    if (status) {
      return {
        teamSize,
        failsRequired: 1,
        status,
        team: ["wren", "kay", "ansel"].slice(0, teamSize),
        failCount: status === "fail" ? 1 : 0,
      };
    }

    return {
      teamSize,
      failsRequired: 1,
      status: index === done.length ? "current" : "upcoming",
    };
  });
}

export function proposal(
  questIndex: number,
  approved: boolean,
  leaderId = "kay",
): ProposalRecord {
  return {
    questIndex,
    leaderId,
    team: ["wren", "kay"],
    votes: {
      wren: "approve",
      kay: "approve",
      ansel: approved ? "approve" : "reject",
      bram: "reject",
      cora: approved ? "approve" : "reject",
    },
    approved,
  };
}

export function game(
  phase: PublicPhaseView,
  patch: Partial<Omit<WatchGameView, "phase">> = {},
): WatchGameView {
  const done = patch.quests ?? quests([]);

  return {
    quests: done,
    questIndex: done.filter(
      (q) => q.status === "success" || q.status === "fail",
    ).length,
    leaderId: "kay",
    rejections: 0,
    score: { good: 0, evil: 0 },
    proposals: [],
    ladyHolderId: null,
    ladyLog: [],
    turn: null,
    timeouts: [] as Array<TurnTimeout>,
    ...patch,
    phase,
  };
}

export function table(
  phase: PublicPhaseView,
  patch: Partial<Omit<WatchGameView, "phase">> = {},
  players: ReadonlyArray<SeatView> = SEATS,
): WatchTableView {
  return {
    stage: "watch",
    code: "KNGT",
    players: [...players],
    settings: { optionalRoles: [], ladyOfTheLake: false, turnTimer: null },
    game: game(phase, patch),
  };
}
