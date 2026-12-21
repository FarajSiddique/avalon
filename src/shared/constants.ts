export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 10;

export type PlayerCount = 5 | 6 | 7 | 8 | 9 | 10;

export function isPlayerCount(n: number): n is PlayerCount {
  return Number.isInteger(n) && n >= MIN_PLAYERS && n <= MAX_PLAYERS;
}

export const TEAM_BALANCE: Readonly<
  Record<PlayerCount, { readonly good: number; readonly evil: number }>
> = {
  5: { good: 3, evil: 2 },
  6: { good: 4, evil: 2 },
  7: { good: 4, evil: 3 },
  8: { good: 5, evil: 3 },
  9: { good: 6, evil: 3 },
  10: { good: 6, evil: 4 },
};

export const QUEST_COUNT = 5;
export const QUESTS_TO_WIN = 3;
export const MAX_REJECTIONS = 5;

export const TURN_TIMER_SECONDS = [30, 60, 90, 120] as const;
export type TurnTimer = (typeof TURN_TIMER_SECONDS)[number] | null;
export const REVEAL_GRACE_MS = 8000;

export type QuestSizes = readonly [number, number, number, number, number];

export const QUEST_TEAM_SIZES: Readonly<Record<PlayerCount, QuestSizes>> = {
  5: [2, 3, 2, 3, 3],
  6: [2, 3, 4, 3, 4],
  7: [2, 3, 3, 4, 4],
  8: [3, 4, 4, 5, 5],
  9: [3, 4, 4, 5, 5],
  10: [3, 4, 4, 5, 5],
};

export function failsRequired(
  playerCount: PlayerCount,
  questIndex: number,
): 1 | 2 {
  return playerCount >= 7 && questIndex === 3 ? 2 : 1;
}

export const ROOM_CODE_LENGTH = 4;
export const ROOM_CODE_ALPHABET = "BCDFGHJKMNPQRSTVWXZ";
export const ROOM_CODE_PATTERN = new RegExp(
  `^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`,
);

export const NAME_MAX_LENGTH = 16;
export const NAME_PATTERN =
  /^(?=.*?(?!\p{Default_Ignorable_Code_Point})[\p{L}\p{N}])[\p{L}\p{N}](?:[\p{L}\p{N} _'-]*[\p{L}\p{N}])?$/u;

export function normalizeName(raw: string): string {
  return raw.normalize("NFC").trim().replaceAll(/\s+/g, " ");
}

export function normalizeRoomCode(raw: string): string {
  return raw.replaceAll(/[^a-zA-Z]/g, "").toUpperCase();
}

export const EMPTY_ROOM_TTL_MS = 10 * 60_000;
export const ROOM_MAX_AGE_MS = 12 * 60 * 60_000;
export const LOBBY_IDLE_TTL_MS = 30 * 60_000;

export const HOST_AWAY_MS = 60_000;

export const MAX_SCREENS = 4;
export const MAX_SCREEN_REQUESTS = 4;
export const HOST_UPDATE_GAP_MS = 250;
export const SCREEN_ID_PATTERN = /^[1-9]\d$/;

export const MESSAGE_BURST = 20;
export const MESSAGE_REFILL_PER_S = 5;
