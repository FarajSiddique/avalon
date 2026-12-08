import type { QuestCard, QuestView, RoomCode } from "@/shared/views";
import { IconCrackedMoon, IconSun } from "@/components/ui/icons";
import { seededRandom } from "@/components/art/seeded";

interface CardFace {
  label: string;
  icon: typeof IconSun;
  className: string;
}

/** Each card's word, icon and colour: never the colour alone. */
export const CARD = {
  success: { label: "Success", icon: IconSun, className: "sl-card--success" },
  fail: { label: "Fail", icon: IconCrackedMoon, className: "sl-card--fail" },
} as const satisfies Record<QuestCard, CardFace>;

/** A whole number from the room's code, the same on every phone. */
function hashCode(code: RoomCode): number {
  let hash = 2_166_136_261;

  for (const char of code) {
    hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16_777_619);
  }

  return hash >>> 0;
}

/**
 * A finished quest's cards in the order they lie on the table. The room
 * keeps only the Fail count, so the cards are rebuilt from it and shuffled
 * with a seed from public facts (the room and the quest), so every phone
 * lays and turns them in the same order. The order says nothing about who
 * played what: nobody's card was ever sent.
 */
export function questCards(
  code: RoomCode,
  index: number,
  quest: Pick<QuestView, "teamSize" | "failCount">,
): Array<QuestCard> {
  const fails = Math.min(quest.failCount ?? 0, quest.teamSize);
  const cards: Array<QuestCard> = Array.from(
    { length: quest.teamSize },
    (_, i) => (i < fails ? "fail" : "success"),
  );
  const random = seededRandom(hashCode(code) + index);

  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const a = cards[i];
    const b = cards[j];

    if (a !== undefined && b !== undefined) {
      cards[i] = b;
      cards[j] = a;
    }
  }

  return cards;
}

/**
 * Cards as a short string ("sfs") and back. A scene's play is memoised on
 * plain values: each message brings new arrays.
 */
export function cardsKey(cards: ReadonlyArray<QuestCard> | null): string {
  return cards
    ? cards.map((card) => (card === "fail" ? "f" : "s")).join("")
    : "";
}

export function cardsFromKey(key: string): Array<QuestCard> | null {
  return key
    ? key.split("").map((c): QuestCard => (c === "f" ? "fail" : "success"))
    : null;
}

/** "No Fail cards were played.", "1 Fail card was played." or "2 Fail cards were played." */
export function failLine(failCount: number): string {
  if (failCount === 0) {
    return "No Fail cards were played.";
  }

  return failCount === 1
    ? "1 Fail card was played."
    : `${failCount} Fail cards were played.`;
}
