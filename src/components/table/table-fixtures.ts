import { avatarFor } from "@/shared/avatar";
import { ROLES } from "@/shared/roles";
import type {
  GameSettings,
  GameView,
  LobbyView,
  PlayerId,
  ProposalRecord,
  QuestView,
  SeatView,
} from "@/shared/views";

type RoleVariant = "merlin" | "assassin";
type TableStep = "propose" | "vote" | "reveal" | "quest" | "result";

const ROOM_CODE = "KNGT";

const ids = {
  wren: "p-wren",
  ansel: "p-ansel",
  mira: "p-mira",
  tobias: "p-tobias",
  isolde: "p-isolde",
  kay: "p-kay",
  bram: "p-bram",
} as const;

export const PLAYER_IDS = ids;

const settings: GameSettings = {
  optionalRoles: ["percival", "morgana", "mordred"],
  ladyOfTheLake: false,
  turnTimer: null,
};

function seat(
  id: PlayerId,
  name: string,
  overrides: Partial<SeatView> = {},
): SeatView {
  return {
    id,
    name,
    isHost: false,
    connected: true,
    ready: true,
    avatar: avatarFor(id),
    ...overrides,
  };
}

const seatedPlayers: Array<SeatView> = [
  seat(ids.wren, "Wren", { isHost: true }),
  seat(ids.ansel, "Ansel"),
  seat(ids.mira, "Mira"),
  seat(ids.tobias, "Tobias"),
  seat(ids.isolde, "Isolde"),
  seat(ids.kay, "Kay"),
  seat(ids.bram, "Bram"),
];

const quest1Team = [ids.wren, ids.mira];
const quest2Team = [ids.ansel, ids.tobias, ids.isolde];
const quest3Team = [ids.wren, ids.mira, ids.bram];

const everyone = seatedPlayers.map((p) => p.id);

function votes(rejecting: Array<PlayerId>): ProposalRecord["votes"] {
  return Object.fromEntries(
    everyone.map((id) => [id, rejecting.includes(id) ? "reject" : "approve"]),
  );
}

const pastProposals: Array<ProposalRecord> = [
  {
    questIndex: 0,
    leaderId: ids.tobias,
    team: quest1Team,
    votes: votes([ids.kay, ids.bram]),
    approved: true,
  },
  {
    questIndex: 1,
    leaderId: ids.isolde,
    team: [ids.isolde, ids.wren, ids.mira],
    votes: votes([ids.tobias, ids.kay, ids.bram, ids.ansel]),
    approved: false,
  },
  {
    questIndex: 1,
    leaderId: ids.kay,
    team: quest2Team,
    votes: votes([ids.wren, ids.mira]),
    approved: true,
  },
  {
    questIndex: 2,
    leaderId: ids.bram,
    team: [ids.bram, ids.kay, ids.tobias],
    votes: votes([ids.wren, ids.ansel, ids.mira, ids.isolde]),
    approved: false,
  },
];

export const voteReveal: ProposalRecord = {
  questIndex: 2,
  leaderId: ids.wren,
  team: quest3Team,
  votes: votes([ids.ansel, ids.isolde]),
  approved: true,
};

const questsBefore: Array<QuestView> = [
  {
    teamSize: 2,
    failsRequired: 1,
    status: "success",
    team: quest1Team,
    failCount: 0,
  },
  {
    teamSize: 3,
    failsRequired: 1,
    status: "fail",
    team: quest2Team,
    failCount: 1,
  },
  { teamSize: 3, failsRequired: 1, status: "current" },
  { teamSize: 4, failsRequired: 2, status: "upcoming" },
  { teamSize: 4, failsRequired: 1, status: "upcoming" },
];

const questsAfter: Array<QuestView> = [
  ...questsBefore.slice(0, 2),
  {
    teamSize: 3,
    failsRequired: 1,
    status: "fail",
    team: quest3Team,
    failCount: 1,
  },
  { teamSize: 4, failsRequired: 2, status: "current" },
  { teamSize: 4, failsRequired: 1, status: "upcoming" },
];

const asWren: GameView["you"] = {
  id: ids.wren,
  isHost: true,
  screenRequests: [],
  role: "merlin",
  alignment: ROLES.merlin.alignment,
  knowledge: { kind: "merlin", evilIds: [ids.tobias, ids.kay] },
  ladyResults: [],
};

const asTobias: GameView["you"] = {
  id: ids.tobias,
  isHost: false,
  screenRequests: [],
  role: "assassin",
  alignment: ROLES.assassin.alignment,
  knowledge: { kind: "evil", allyIds: [ids.kay, ids.bram] },
  ladyResults: [],
};

const quest3Base: Omit<GameView, "phase"> = {
  stage: "game",
  code: ROOM_CODE,
  players: seatedPlayers,
  settings,
  bigScreen: false,
  you: asWren,
  quests: questsBefore,
  questIndex: 2,
  leaderId: ids.wren,
  rejections: 1,
  score: { good: 1, evil: 1 },
  proposals: pastProposals,
  ladyHolderId: null,
  ladyLog: [],
  turn: null,
  timeouts: [],
};

export const tableViews: Record<TableStep, GameView> = {
  propose: {
    ...quest3Base,
    phase: {
      name: "team_building",
      teamSize: 3,
      draftIds: [ids.wren, ids.mira],
    },
  },
  vote: {
    ...quest3Base,
    phase: {
      name: "team_vote",
      teamIds: quest3Team,
      votedIds: [ids.ansel, ids.tobias, ids.kay],
      yourVote: null,
    },
  },
  reveal: {
    ...quest3Base,
    rejections: 0,
    proposals: [...pastProposals, voteReveal],
    phase: {
      name: "quest",
      teamIds: quest3Team,
      playedIds: [],
      playedCount: 0,
      onTeam: true,
      yourCard: null,
    },
  },
  quest: {
    ...quest3Base,
    rejections: 0,
    proposals: [...pastProposals, voteReveal],
    phase: {
      name: "quest",
      teamIds: quest3Team,
      playedIds: [ids.mira],
      playedCount: 1,
      onTeam: true,
      yourCard: null,
    },
  },
  result: {
    ...quest3Base,
    quests: questsAfter,
    questIndex: 3,
    leaderId: ids.ansel,
    rejections: 0,
    score: { good: 1, evil: 2 },
    proposals: [...pastProposals, voteReveal],
    phase: { name: "team_building", teamSize: 4, draftIds: [] },
  },
};

export const roleViews: Record<RoleVariant, GameView> = {
  merlin: {
    ...quest3Base,
    quests: questsBefore.map((q, i) => ({
      teamSize: q.teamSize,
      failsRequired: q.failsRequired,
      status: i === 0 ? "current" : "upcoming",
    })),
    questIndex: 0,
    leaderId: ids.tobias,
    rejections: 0,
    score: { good: 0, evil: 0 },
    proposals: [],
    phase: {
      name: "role_reveal",
      confirmedIds: [ids.mira, ids.kay],
      youConfirmed: false,
    },
  },
  assassin: {
    ...quest3Base,
    you: asTobias,
    quests: questsBefore.map((q, i) => ({
      teamSize: q.teamSize,
      failsRequired: q.failsRequired,
      status: i === 0 ? "current" : "upcoming",
    })),
    questIndex: 0,
    leaderId: ids.tobias,
    rejections: 0,
    score: { good: 0, evil: 0 },
    proposals: [],
    phase: {
      name: "role_reveal",
      confirmedIds: [ids.mira, ids.kay],
      youConfirmed: false,
    },
  },
};

export type EndingOutcome = "hit" | "miss";

const asIsolde: GameView["you"] = {
  id: ids.isolde,
  isHost: false,
  screenRequests: [],
  role: "servant",
  alignment: ROLES.servant.alignment,
  knowledge: { kind: "none" },
  ladyResults: [],
};

const asWrenAssassin: GameView["you"] = {
  id: ids.wren,
  isHost: true,
  screenRequests: [],
  role: "assassin",
  alignment: ROLES.assassin.alignment,
  knowledge: { kind: "evil", allyIds: [ids.kay, ids.bram] },
  ladyResults: [],
};

const endQuests: Array<QuestView> = [
  ...questsBefore.slice(0, 2),
  {
    teamSize: 3,
    failsRequired: 1,
    status: "success",
    team: quest3Team,
    failCount: 0,
  },
  {
    teamSize: 4,
    failsRequired: 2,
    status: "success",
    team: [ids.wren, ids.mira, ids.isolde, ids.tobias],
    failCount: 0,
  },
  { teamSize: 4, failsRequired: 1, status: "upcoming" },
];

const endRoles = {
  [ids.wren]: "assassin",
  [ids.ansel]: "percival",
  [ids.mira]: "servant",
  [ids.tobias]: "servant",
  [ids.isolde]: "servant",
  [ids.kay]: "morgana",
  [ids.bram]: "mordred",
} as const;

const endBase: Omit<GameView, "phase"> = {
  ...quest3Base,
  you: asIsolde,
  quests: endQuests,
  questIndex: 4,
  leaderId: ids.isolde,
  rejections: 0,
  score: { good: 3, evil: 1 },
};

export function assassinationView(host = false): GameView {
  return {
    ...endBase,
    you: host ? asWrenAssassin : asIsolde,
    phase: { name: "assassination" },
  };
}

export function endingView(outcome: EndingOutcome, host = false): GameView {
  const merlin = outcome === "hit" ? ids.tobias : ids.mira;

  return {
    ...endBase,
    you: host ? asWrenAssassin : asIsolde,
    phase: {
      name: "game_over",
      winner: outcome === "hit" ? "evil" : "good",
      reason: outcome === "hit" ? "merlin_assassinated" : "merlin_survived",
      roles: { ...endRoles, [merlin]: "merlin" },
      assassinTargetId: ids.tobias,
    },
  };
}

export function lobbyAfter(host = false): LobbyView {
  return {
    stage: "lobby",
    code: ROOM_CODE,
    players: seatedPlayers.map((p) => ({ ...p, ready: false })),
    settings,
    bigScreen: false,
    you: {
      id: host ? ids.wren : ids.isolde,
      isHost: host,
      screenRequests: [],
    },
    startBlockers: [{ kind: "not_ready", playerIds: everyone }],
    endedEarlyBy: null,
  };
}
