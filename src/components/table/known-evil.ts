import type { GameView, PlayerId } from "@/shared/views";

export function knownEvilIds(you: GameView["you"]): ReadonlySet<PlayerId> {
  const known = new Set<PlayerId>();

  if (you.knowledge.kind === "merlin") {
    for (const id of you.knowledge.evilIds) {
      known.add(id);
    }
  }

  if (you.knowledge.kind === "evil") {
    for (const id of you.knowledge.allyIds) {
      known.add(id);
    }
  }

  for (const result of you.ladyResults) {
    if (result.alignment === "evil") {
      known.add(result.playerId);
    }
  }

  if (you.alignment === "evil") {
    known.add(you.id);
  } else {
    known.delete(you.id);
  }

  return known;
}
