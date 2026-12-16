import { useCallback, useSyncExternalStore } from "react";
import {
  getVolume,
  holdQuiet,
  isEnabled,
  setEnabled,
  setVolume,
  startAmbienceLoop,
  stopAmbienceLoop,
  subscribe,
} from "./engine";
import { noSnapshot, noSubscription } from "../no-subscription";
import { DEFAULT_VOLUME } from "./volume";

const serverSnapshot = () => false;
const serverVolume = () => DEFAULT_VOLUME;

export interface SoundToggle {
  enabled: boolean;
  volume: number;
  setEnabled: (on: boolean) => void;
  setVolume: (volume: number) => void;
  toggle: () => void;
}

export function useSoundToggle(): SoundToggle {
  const enabled = useSyncExternalStore(subscribe, isEnabled, serverSnapshot);
  const volume = useSyncExternalStore(subscribe, getVolume, serverVolume);
  const toggle = useCallback(() => setEnabled(!isEnabled()), []);

  return { enabled, volume, setEnabled, setVolume, toggle };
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

export function useQuiet(on: boolean): void {
  useSyncExternalStore(on ? holdQuiet : noSubscription, noSnapshot, noSnapshot);
}
