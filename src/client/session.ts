import { KICKED_ROOMS_KEY, SEAT_KEY_PREFIX } from "./storage-keys";
import type { RoomCode } from "@/shared/views";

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
  } catch {}
}

const newSeats = new Set<RoomCode>();

export function markNewSeat(code: RoomCode): void {
  newSeats.add(code);
}

export function takeNewSeat(code: RoomCode): boolean {
  return newSeats.delete(code);
}

export function clearToken(code: RoomCode): void {
  try {
    window.localStorage.removeItem(seatKey(code));
  } catch {}
}

export const KICKED_ROOMS_CAP = 20;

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

export function rememberKicked(code: RoomCode): void {
  try {
    window.localStorage.setItem(
      KICKED_ROOMS_KEY,
      JSON.stringify(withKickedRoom(loadKickedRooms(), code)),
    );
  } catch {}
}

export function wasKicked(code: RoomCode): boolean {
  return loadKickedRooms().includes(code);
}
