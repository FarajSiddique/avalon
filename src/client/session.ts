/**
 * Seat tokens live in localStorage, one per room code, so a refresh or a
 * phone waking up gets the same seat back. Storage can be unavailable
 * (private mode), so every access is guarded.
 */

import { KICKED_ROOMS_KEY, SEAT_KEY_PREFIX } from "./storage-keys";
import type { RoomCode } from "@/shared/views";

/** The localStorage key for one room's seat token. */
export const seatKey = (code: RoomCode): string => `${SEAT_KEY_PREFIX}${code}`;

export function loadToken(code: RoomCode): string | null {
  try {
    return window.localStorage.getItem(seatKey(code));
  } catch {
    return null;
  }
}

export function saveToken(code: RoomCode, token: string): void {
  try {
    window.localStorage.setItem(seatKey(code), token);
  } catch {
    // The seat still works for this page load.
  }
}

export function clearToken(code: RoomCode): void {
  try {
    window.localStorage.removeItem(seatKey(code));
  } catch {
    // Nothing to clear.
  }
}

/** How many removed rooms a browser remembers. Rooms are short-lived. */
export const KICKED_ROOMS_CAP = 20;

/** The stored list, or empty when it is missing, unreadable or malformed. */
export function parseKickedRooms(raw: string | null): Array<string> {
  if (!raw) {
    return [];
  }

  try {
    const value: unknown = JSON.parse(raw);

    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

/** The list with `code` added last, at most the cap, oldest dropped. */
export function withKickedRoom(
  codes: ReadonlyArray<string>,
  code: string,
): Array<string> {
  return [...codes.filter((c) => c !== code), code].slice(-KICKED_ROOMS_CAP);
}

function loadKickedRooms(): Array<string> {
  try {
    return parseKickedRooms(window.localStorage.getItem(KICKED_ROOMS_KEY));
  } catch {
    return [];
  }
}

/**
 * The host removed this browser from the room. Opening the room's link
 * again shows that notice instead of the join form. The room itself keeps
 * no ban: a private tab or another device can still join.
 */
export function rememberKicked(code: RoomCode): void {
  try {
    window.localStorage.setItem(
      KICKED_ROOMS_KEY,
      JSON.stringify(withKickedRoom(loadKickedRooms(), code)),
    );
  } catch {
    // Without storage, only this page load remembers it.
  }
}

export function wasKicked(code: RoomCode): boolean {
  return loadKickedRooms().includes(code);
}
