import { SCREEN_KEY_PREFIX } from "./storage-keys";
import type { RoomCode } from "@/shared/views";

export const screenKey = (code: RoomCode): string =>
  `${SCREEN_KEY_PREFIX}${code}`;

export function loadScreenToken(code: RoomCode): string | null {
  try {
    return window.localStorage.getItem(screenKey(code));
  } catch {
    return null;
  }
}

export function saveScreenToken(code: RoomCode, token: string): void {
  try {
    window.localStorage.setItem(screenKey(code), token);
  } catch {}
}

export function clearScreenToken(code: RoomCode): void {
  try {
    window.localStorage.removeItem(screenKey(code));
  } catch {}
}
