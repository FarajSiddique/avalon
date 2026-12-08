import type { QuestCard, QuestView, RoomCode } from "@/shared/views";
import { IconCrackedMoon, IconSun } from "@/components/ui/icons";
import { seededRandom } from "@/components/art/seeded";

interface CardFace {
  label: string;
  icon: typeof IconSun;
  className: string;
}

export const CARD = {
  success: { label: "Success", icon: IconSun, className: "sl-card--success" },
  fail: { label: "Fail", icon: IconCrackedMoon, className: "sl-card--fail" },
} as const satisfies Record<QuestCard, CardFace>;

function hashCode(code: RoomCode): number {
  let hash = 2_166_136_261;

  for (const char of code) {
    hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16_777_619);
  }

  return hash >>> 0;
}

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

export function failLine(failCount: number): string {
  if (failCount === 0) {
    return "No Fail cards were played.";
  }

  return failCount === 1
    ? "1 Fail card was played."
    : `${failCount} Fail cards were played.`;
}
