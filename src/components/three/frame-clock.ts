export function frameSeconds(now: number, last: number): number {
  return Math.max(0, now - last) / 1000;
}
