import { useCallback, useSyncExternalStore } from "react";
import {
  isEnabled,
  setEnabled,
  startAmbienceLoop,
  stopAmbienceLoop,
  subscribe,
} from "./engine";
import { noSnapshot, noSubscription } from "../no-subscription";

const serverSnapshot = () => false;

export interface SoundToggle {
  enabled: boolean;
  setEnabled: (on: boolean) => void;
  toggle: () => void;
}

export function useSoundToggle(): SoundToggle {
  const enabled = useSyncExternalStore(subscribe, isEnabled, serverSnapshot);
  const toggle = useCallback(() => setEnabled(!isEnabled()), []);

  return { enabled, setEnabled, toggle };
}

export function useAmbience(on: boolean): void {
  useSyncExternalStore(
    on ? holdAmbience : noSubscription,
    noSnapshot,
    noSnapshot,
  );
}

function holdAmbience(): () => void {
  startAmbienceLoop();

  return stopAmbienceLoop;
}
