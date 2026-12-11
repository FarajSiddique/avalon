interface Seated {
  players: ReadonlyArray<{ id: string; name: string }>;
}

export function playerName(view: Seated, id: string): string {
  return view.players.find((p) => p.id === id)?.name ?? "Unknown";
}

export function playerNames(
  view: Seated,
  playerIds: ReadonlyArray<string>,
): Array<string> {
  return playerIds.map((id) => playerName(view, id));
}

export function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase();
}

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five"] as const;

export function numberWord(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
}
