/**
 * The quest result as it opens, in milliseconds. Shared by the stage (cards,
 * crown, sound) and the side panel (moon, score) so they stay in step.
 * The whole sequence is under three seconds, and a tap skips it.
 */
export const RESULT_TIMELINE = {
  /** The face-down cards slide over each other. */
  shuffle: 0,
  /** Each card turns; the long gap before the last is the held breath. */
  turns: [600, 950, 1700],
  /** The last card lifts a little while everyone waits. */
  breath: 1050,
  /** Success or failure on the quest's moon, and the words. */
  outcome: 2050,
  score: 2200,
  /** The crown flies to the next leader, and the line saying so rises. */
  crown: 2350,
  /** Everything has settled. */
  end: 2950,
} as const;

/**
 * When each of `count` cards turns: the first at the first turn, the rest
 * a beat apart (closer together for a big team), and the last always after
 * the held breath, so a team of any size reaches the outcome on time.
 */
export function cardTurns(count: number): Array<number> {
  const [first = 600, second = 950, last = 1700] = RESULT_TIMELINE.turns;

  if (count <= 1) {
    return count === 1 ? [last] : [];
  }

  // Every card but the last, spread from the first turn, never past 1300.
  const gap = count > 2 ? Math.min(second - first, 700 / (count - 2)) : 0;

  return [
    ...Array.from({ length: count - 1 }, (_, i) => Math.round(first + i * gap)),
    last,
  ];
}

/**
 * Votes revealed: a beat of suspense, then every vote turns at once, then
 * the tally. A rejected team then spins the next pip into a star and the
 * crown flies to the next leader. Under two and a half seconds; a tap
 * skips it.
 */
export const REVEAL_TIMELINE = {
  turn: 700,
  tally: 1000,
  /** Rejected: the next rejected pip spins into a star. */
  pip: 1350,
  /** Rejected: the crown flies to the next leader. */
  crown: 1650,
  /** Everything has settled. */
  end: 2300,
} as const;

export function ms(value: number): string {
  return `${value}ms`;
}
