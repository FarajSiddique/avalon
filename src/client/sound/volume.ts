export const DEFAULT_VOLUME = 100;
export const VOLUME_STEP = 5;

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_VOLUME;
  }

  return Math.min(100, Math.max(0, Math.round(value)));
}

export function parseVolume(stored: string | null): number {
  if (stored === null || stored.trim() === "") {
    return DEFAULT_VOLUME;
  }

  return clampVolume(Number(stored));
}

export function volumeGain(volume: number): number {
  const level = clampVolume(volume) / 100;

  return level * level;
}

export function volumeToRestore(volume: number, lastHeard: number): number {
  if (volume > 0) {
    return volume;
  }

  return lastHeard > 0 ? lastHeard : DEFAULT_VOLUME;
}
