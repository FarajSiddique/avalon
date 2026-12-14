import { useSyncExternalStore } from "react";
import { createDevStore } from "@/client/dev-store";

interface EndingHold {
  playing: number;
}

const store = createDevStore<EndingHold>("ending", () => ({ playing: 0 }));

export function holdForEnding(): () => void {
  store.setState((s) => ({ playing: s.playing + 1 }));

  return () => store.setState((s) => ({ playing: s.playing - 1 }));
}

function playing(): boolean {
  return store.getState().playing > 0;
}

export function useEndingPlaying(): boolean {
  return useSyncExternalStore(store.subscribe, playing, () => false);
}
