import {
  LAST_HEARD_VOLUME_STORAGE_KEY,
  SOUND_STORAGE_KEY,
  VOLUME_STORAGE_KEY,
} from "@/client/storage-keys";
import { startAmbience, type AmbienceHandle } from "./ambience";
import { CUES, renderCue, type CueName, type CueOptions } from "./cues";
import { createMasterChain, MASTER_LEVEL } from "./master";
import {
  clampVolume,
  parseVolume,
  volumeGain,
  volumeToRestore,
} from "./volume";

const MAX_VOICES = 12;
const DOUBLE_TRIGGER = 0.04;
const LIMITER_SETTLE = 0.15;

export interface CueHandle {
  stop: () => void;
}

const SILENT_HANDLE: CueHandle = { stop: () => {} };

interface Voice {
  bus: GainNode;
  end: number;
  done: boolean;
}

type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext };
type ActivationNavigator = Navigator & {
  userActivation?: { hasBeenActive: boolean };
};

let enabled: boolean | null = null;
let volume: number | null = null;
let lastHeard: number | null = null;
let context: AudioContext | null = null;
let master: GainNode | null = null;
let masterBorn = 0;
let voices: Array<Voice> = [];
const lastPlayed = new Map<string, number>();
const listeners = new Set<() => void>();
let ambienceWanted = 0;
let ambience: AmbienceHandle | null = null;
let quiet = 0;

function inBrowser(): boolean {
  return typeof window !== "undefined" && typeof navigator !== "undefined";
}

function readStored(): boolean {
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

function writeStored(on: boolean): void {
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, on ? "on" : "off");
  } catch {}
}

function readVolume(key: string): number {
  try {
    return parseVolume(window.localStorage.getItem(key));
  } catch {
    return parseVolume(null);
  }
}

function writeVolume(key: string, value: number): void {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {}
}

function masterLevel(): number {
  return MASTER_LEVEL * volumeGain(getVolume());
}

function rampMaster(): void {
  if (!context || !master) {
    return;
  }

  try {
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.setTargetAtTime(masterLevel(), context.currentTime, 0.03);
  } catch {}
}

function hasGesture(): boolean {
  const activation = (navigator as ActivationNavigator).userActivation;

  return activation ? activation.hasBeenActive : true;
}

function audio(): { context: AudioContext; master: GainNode } | null {
  if (!inBrowser() || !hasGesture()) {
    return null;
  }

  if (!context) {
    const Ctor =
      window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;

    if (!Ctor) {
      return null;
    }

    try {
      context = new Ctor({ latencyHint: "interactive" });
    } catch {
      context = null;

      return null;
    }
  }

  if (!master) {
    try {
      master = createMasterChain(context);
      master.gain.value = masterLevel();
      masterBorn = context.currentTime;
    } catch {
      return null;
    }
  }

  if (context.state === "suspended") {
    context.resume().catch(() => {});
  }

  return { context, master };
}

function release(voice: Voice, fade: number): void {
  if (voice.done || !context) {
    return;
  }

  voice.done = true;
  const now = context.currentTime;

  try {
    voice.bus.gain.cancelScheduledValues(now);
    voice.bus.gain.setTargetAtTime(0, now, fade / 3);
  } catch {}

  window.setTimeout(
    () => {
      try {
        voice.bus.disconnect();
      } catch {}
    },
    fade * 1000 + 60,
  );
}

function silence(): void {
  const old = master;

  voices.forEach((voice) => release(voice, 0.08));
  voices = [];
  lastPlayed.clear();
  syncAmbience();
  master = null;

  if (!context || !old) {
    return;
  }

  try {
    old.gain.cancelScheduledValues(context.currentTime);
    old.gain.setTargetAtTime(0, context.currentTime, 0.02);
  } catch {}

  window.setTimeout(() => {
    try {
      old.disconnect();
    } catch {}
  }, 150);
}

function unlock(): void {
  if (isEnabled()) {
    audio();
    syncAmbience();
  }

  if (context?.state === "running") {
    window.removeEventListener("pointerdown", unlock, true);
    window.removeEventListener("keydown", unlock, true);
  }
}

if (inBrowser()) {
  window.addEventListener("pointerdown", unlock, {
    capture: true,
    passive: true,
  });
  window.addEventListener("keydown", unlock, { capture: true, passive: true });
}

export function isEnabled(): boolean {
  if (!inBrowser()) {
    return false;
  }

  if (enabled === null) {
    enabled = readStored() && getVolume() > 0;
  }

  return enabled;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function getVolume(): number {
  if (!inBrowser()) {
    return parseVolume(null);
  }

  if (volume === null) {
    volume = readVolume(VOLUME_STORAGE_KEY);
  }

  return volume;
}

function storeVolume(value: number): void {
  const previous = getVolume();

  if (value === 0 && previous > 0) {
    lastHeard = previous;
    writeVolume(LAST_HEARD_VOLUME_STORAGE_KEY, previous);
  }

  volume = value;
  writeVolume(VOLUME_STORAGE_KEY, value);
}

function switchSound(on: boolean, announce: boolean): void {
  enabled = on;
  writeStored(on);

  try {
    if (on) {
      if (announce) {
        play("sound-on");
      }

      syncAmbience();
    } else {
      silence();
    }
  } catch {}
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

export function setEnabled(on: boolean): void {
  if (!inBrowser()) {
    return;
  }

  if (on && getVolume() === 0) {
    const restored = volumeToRestore(
      0,
      lastHeard ?? readVolume(LAST_HEARD_VOLUME_STORAGE_KEY),
    );

    storeVolume(restored);
  }

  switchSound(on, true);
  notify();
}

export function setVolume(value: number): void {
  if (!inBrowser()) {
    return;
  }

  const next = clampVolume(value);
  const wasEnabled = isEnabled();

  storeVolume(next);

  if (next === 0) {
    if (wasEnabled) {
      switchSound(false, false);
    }
  } else if (wasEnabled) {
    rampMaster();
  } else {
    switchSound(true, false);
  }

  notify();
}

const CUE_EVENT = "avalon:cue";

function buzz(cue: CueName, delay: number): void {
  const pattern = CUES[cue].vibrate;

  if (
    pattern &&
    delay === 0 &&
    isEnabled() &&
    typeof navigator.vibrate === "function"
  ) {
    navigator.vibrate([...pattern]);
  }
}

export function holdQuiet(): () => void {
  if (!inBrowser()) {
    return () => {};
  }

  quiet += 1;
  syncAmbience();

  return () => {
    quiet = Math.max(0, quiet - 1);
    syncAmbience();
  };
}

export function play(cue: CueName, options: CueOptions = {}): CueHandle {
  if (quiet > 0) {
    buzz(cue, options.delay ?? 0);

    return SILENT_HANDLE;
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(CUE_EVENT, {
        detail: { cue, delay: options.delay ?? 0 },
      }),
    );
  }

  if (!isEnabled()) {
    return SILENT_HANDLE;
  }

  try {
    const live = audio();

    if (!live) {
      return SILENT_HANDLE;
    }

    const now = live.context.currentTime;
    const delay = Math.max(0, options.delay ?? 0);
    const index = options.index ?? 0;
    const key = `${cue}:${index}:${Math.round(delay * 100)}`;
    const last = lastPlayed.get(key);

    if (last !== undefined && now - last < DOUBLE_TRIGGER) {
      return SILENT_HANDLE;
    }

    lastPlayed.set(key, now);

    voices = voices.filter((voice) => !voice.done && voice.end > now);

    while (voices.length >= MAX_VOICES) {
      const oldest = voices.shift();

      if (oldest) {
        release(oldest, 0.05);
      }
    }

    const spec = CUES[cue];
    const at = now + 0.01 + delay;
    const bus = renderCue(
      live.context,
      live.master,
      cue,
      at,
      index,
      at - masterBorn >= LIMITER_SETTLE,
    );
    const voice: Voice = { bus, end: at + spec.length + 0.05, done: false };

    voices.push(voice);
    window.setTimeout(
      () => {
        voice.done = true;

        try {
          bus.disconnect();
        } catch {}
      },
      (voice.end - now) * 1000 + 200,
    );

    if (
      spec.vibrate &&
      delay === 0 &&
      typeof navigator.vibrate === "function"
    ) {
      navigator.vibrate([...spec.vibrate]);
    }

    return { stop: () => release(voice, 0.06) };
  } catch {
    return SILENT_HANDLE;
  }
}

function syncAmbience(): void {
  const want =
    ambienceWanted > 0 && quiet === 0 && isEnabled() && !document.hidden;

  try {
    if (want && !ambience) {
      const live = audio();

      if (live) {
        ambience = startAmbience(live.context, live.master);
      }
    } else if (!want && ambience) {
      const fading = ambience;

      ambience = null;
      fading.stop(isEnabled() && !document.hidden ? undefined : 0.08);
    }
  } catch {
    ambience = null;
  }
}

export function startAmbienceLoop(): void {
  if (!inBrowser()) {
    return;
  }

  if (ambienceWanted === 0) {
    document.addEventListener("visibilitychange", syncAmbience);
  }

  ambienceWanted += 1;
  syncAmbience();
}

export function stopAmbienceLoop(): void {
  if (!inBrowser()) {
    return;
  }

  ambienceWanted = Math.max(0, ambienceWanted - 1);

  if (ambienceWanted === 0) {
    document.removeEventListener("visibilitychange", syncAmbience);
  }

  syncAmbience();
}
