import { useSyncExternalStore } from "react";
import { createDevStore } from "@/client/dev-store";
import { SAVED_LOOK_KEY } from "@/client/storage-keys";
import { DEFAULT_AVATAR, sanitizeAvatar, type Avatar } from "@/shared/avatar";

export function loadSavedAvatar(): Avatar | null {
  try {
    const raw = localStorage.getItem(SAVED_LOOK_KEY);

    return raw ? sanitizeAvatar(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function load(): Avatar {
  return loadSavedAvatar() ?? DEFAULT_AVATAR;
}

const store = createDevStore<Avatar>("avatar", () =>
  typeof window === "undefined" ? DEFAULT_AVATAR : load(),
);

function subscribe(listener: () => void): () => void {
  const unsubscribe = store.subscribe(listener);

  const onStorage = (event: StorageEvent) => {
    if (event.key === SAVED_LOOK_KEY) {
      store.setState(load(), true);
    }
  };

  window.addEventListener("storage", onStorage);

  return () => {
    unsubscribe();
    window.removeEventListener("storage", onStorage);
  };
}

export function setAvatar(next: Partial<Avatar>): void {
  saveAvatar({ ...store.getState(), ...next });
}

export function saveAvatar(next: Avatar): void {
  const value = sanitizeAvatar(next);

  try {
    localStorage.setItem(SAVED_LOOK_KEY, JSON.stringify(value));
  } catch {}

  store.setState(value, true);
}

const serverSnapshot = (): Avatar => DEFAULT_AVATAR;

export function useAvatar(): Avatar {
  return useSyncExternalStore(subscribe, store.getState, serverSnapshot);
}
