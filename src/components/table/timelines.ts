export const RESULT_TIMELINE = {
  shuffle: 0,
  turns: [600, 950, 1700],
  breath: 1050,
  outcome: 2050,
  score: 2200,
  crown: 2350,
  end: 2950,
} as const;

export function cardTurns(count: number): Array<number> {
  const [first = 600, second = 950, last = 1700] = RESULT_TIMELINE.turns;

  if (count <= 1) {
    return count === 1 ? [last] : [];
  }

  const gap = count > 2 ? Math.min(second - first, 700 / (count - 2)) : 0;

  return [
    ...Array.from({ length: count - 1 }, (_, i) => Math.round(first + i * gap)),
    last,
  ];
}

export const REVEAL_TIMELINE = {
  turn: 700,
  tally: 1000,
  pip: 1350,
  crown: 1650,
  end: 2300,
} as const;

export const ENDING_TIMELINE = {
  strike: {
    solid: 420,
    after: 600,
  },
  good: { verdict: 1200 },
  evil: { verdict: 1300 },
  roles: 240,
  end: 700,
} as const;

export function ms(value: number): string {
  return `${value}ms`;
}
