import { knownNames } from "@/components/role/known-names";

interface Named {
  readonly players: ReadonlyArray<{ readonly name: string }>;
}

export function cutNames({ players }: Named): Map<string, string> {
  return new Map(
    knownNames(players.map((p) => p.name))
      .filter((name) => name.shown !== name.full)
      .map((name) => [name.full, name.shown]),
  );
}

export function cutLine(
  cuts: ReadonlyMap<string, string>,
  text: string,
): string {
  return [...cuts.keys()]
    .toSorted((a, b) => b.length - a.length)
    .reduce(
      (line, full) => line.replaceAll(full, cuts.get(full) ?? full),
      text,
    );
}
