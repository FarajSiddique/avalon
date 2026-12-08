import { useSyncExternalStore } from "react";
import { createDevStore } from "@/client/dev-store";

const KEY = "avalon:starlit-name:v1";

function load(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

const store = createDevStore<string | null>("your-name", () =>
  typeof window === "undefined" ? null : load(),
);

export function setYourName(name: string | null | undefined): void {
  const value = name?.trim() ? name.trim() : null;

  try {
    if (value) {
      sessionStorage.setItem(KEY, value);
    } else {
      sessionStorage.removeItem(KEY);
    }
  } catch {}

  store.setState(value, true);
}

const serverSnapshot = (): null => null;

export function useYourName(): string | null {
  return useSyncExternalStore(store.subscribe, store.getState, serverSnapshot);
}
