import { useSyncExternalStore } from "react";
import { createDevStore } from "@/client/dev-store";

interface EndingHold {
  playing: number;
  unseen: number;
}

const store = createDevStore<EndingHold>("ending", () => ({
  playing: 0,
  unseen: 0,
}));

function hold(key: keyof EndingHold): () => void {
  store.setState((s) => ({ ...s, [key]: s[key] + 1 }));

  return () => store.setState((s) => ({ ...s, [key]: s[key] - 1 }));
}

export function holdForEnding(): () => void {
  return hold("playing");
}

export function holdUnseenEnding(): () => void {
  return hold("unseen");
}

function playing(): boolean {
  return store.getState().playing > 0;
}

function unseen(): boolean {
  return store.getState().unseen > 0;
}

export function useEndingPlaying(): boolean {
  return useSyncExternalStore(store.subscribe, playing, () => false);
}

export function useEndingUnseen(): boolean {
  return useSyncExternalStore(store.subscribe, unseen, () => false);
}
