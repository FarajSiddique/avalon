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

export function joinNames(names: ReadonlyArray<string>): string {
  if (names.length <= 1) {
    return names[0] ?? "";
  }

  if (names.length === 2) {
    return `${names[0]} and ${names[1]}`;
  }

  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase();
}

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five"] as const;

export function numberWord(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
}
