/** The fields the name helpers read: any view's seat list. */
interface Seated {
  players: ReadonlyArray<{ id: string; name: string }>;
}

/** A player's name from a view, or "Unknown" for an id not at the table. */
export function playerName(view: Seated, id: string): string {
  return view.players.find((p) => p.id === id)?.name ?? "Unknown";
}

export function playerNames(
  view: Seated,
  playerIds: ReadonlyArray<string>,
): Array<string> {
  return playerIds.map((id) => playerName(view, id));
}

/** "Wren", "Wren and Mira", "Wren, Mira and Bram". */
export function joinNames(names: ReadonlyArray<string>): string {
  if (names.length <= 1) {
    return names[0] ?? "";
  }

  if (names.length === 2) {
    return `${names[0]} and ${names[1]}`;
  }

  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** The letter shown inside a player's star. */
export function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase();
}

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five"] as const;

/** Small counts read better as words: "three stars". */
export function numberWord(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
}
