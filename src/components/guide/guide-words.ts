import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  QUEST_COUNT,
  QUEST_TEAM_SIZES,
  TEAM_BALANCE,
  TURN_TIMER_SECONDS,
  failsRequired,
  isPlayerCount,
  type PlayerCount,
} from "@/shared/constants";
import { OPTIONAL_ROLES, ROLES, type Role } from "@/shared/roles";
import { evilRoleCount } from "@/shared/settings";
import { longTimer } from "@/components/table/timer-words";
import type { GuideRoom } from "./guide-room";

const WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
] as const;

export function numberWord(n: number): string {
  return WORDS[n] ?? String(n);
}

export function capitalised(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

export const PLAYER_COUNTS: ReadonlyArray<PlayerCount> = Array.from(
  { length: MAX_PLAYERS - MIN_PLAYERS + 1 },
  (_, index) => MIN_PLAYERS + index,
).filter(isPlayerCount);

export const QUEST_INDEXES: ReadonlyArray<number> = Array.from(
  { length: QUEST_COUNT },
  (_, index) => index,
);

export interface TeamRow {
  playerCount: PlayerCount;
  good: number;
  evil: number;
  quests: Array<{ size: number; fails: number }>;
}

export function teamRows(room: GuideRoom | null): Array<TeamRow> {
  const counts =
    room && isPlayerCount(room.playerCount)
      ? [room.playerCount]
      : PLAYER_COUNTS;

  return counts.map((playerCount) => ({
    playerCount,
    ...TEAM_BALANCE[playerCount],
    quests: QUEST_TEAM_SIZES[playerCount].map((size, index) => ({
      size,
      fails: failsRequired(playerCount, index),
    })),
  }));
}

export function hardQuestLine(room: GuideRoom | null): string | null {
  const rows = teamRows(room);
  const row = rows.find((r) => r.quests.some((quest) => quest.fails > 1));

  if (!row) {
    return null;
  }

  const index = row.quests.findIndex((quest) => quest.fails > 1);
  const fails = numberWord(row.quests[index]?.fails ?? 0);
  const rule = `uest ${index + 1} needs ${fails} Fails to sink.`;

  return rows.length === 1
    ? `Q${rule}`
    : `With ${row.playerCount} or more players, q${rule}`;
}

export interface RoleRow {
  role: Role;
  optional: boolean;
}

const isOptional = (role: Role): boolean =>
  OPTIONAL_ROLES.some((optional) => optional === role);

function inPlay(role: Role, { playerCount, settings }: GuideRoom): boolean {
  if (isOptional(role)) {
    return settings.optionalRoles.some((chosen) => chosen === role);
  }

  return (
    role !== "minion" ||
    !isPlayerCount(playerCount) ||
    TEAM_BALANCE[playerCount].evil > evilRoleCount(settings)
  );
}

const ROLE_ORDER: ReadonlyArray<Role> = [
  "merlin",
  "percival",
  "servant",
  "assassin",
  "minion",
  "mordred",
  "morgana",
  "oberon",
];

export function roleRows(room: GuideRoom | null): Array<RoleRow> {
  return ROLE_ORDER.flatMap((role) =>
    room === null || inPlay(role, room)
      ? [{ role, optional: room === null && isOptional(role) }]
      : [],
  );
}

export function knowledgeLine(role: Role, room: GuideRoom | null): string {
  const certain =
    role === "percival" &&
    room !== null &&
    !room.settings.optionalRoles.includes("morgana");

  return certain
    ? "Morgana is not in this game, so you see only Merlin and know for certain."
    : ROLES[role].knowledge;
}

const TIMER_CHOICES = `between ${TURN_TIMER_SECONDS[0]} and ${TURN_TIMER_SECONDS.at(-1)} seconds`;

export function timerLine(room: GuideRoom | null): string | null {
  if (room && room.settings.turnTimer === null) {
    return null;
  }

  const lady = room === null || room.settings.ladyOfTheLake;
  const limit = room ? longTimer(room.settings.turnTimer) : TIMER_CHOICES;
  const steps = lady
    ? "Each leader, vote, quest card and Lady's pick"
    : "Each leader, vote and quest card";
  const late = lady
    ? "votes count as Approve, cards count as Success, and the Lady examines someone at random."
    : "votes count as Approve and cards count as Success.";

  return `${steps} gets ${limit}. When time runs out, ${late} If the leader runs out of time, the lead passes on and it counts as a rejected team.`;
}
