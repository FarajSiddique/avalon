const D4 = 293.665;
const STEPS = [0, 2, 4, 7, 9] as const;

export function pitch(degree: number): number {
  const octave = Math.floor(degree / STEPS.length);
  const index = ((degree % STEPS.length) + STEPS.length) % STEPS.length;
  const semitones = (STEPS[index] ?? 0) + 12 * octave;

  return frequency(semitones);
}

export function frequency(semitones: number): number {
  return D4 * 2 ** (semitones / 12);
}
