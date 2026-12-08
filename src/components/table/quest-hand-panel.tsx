import { useId, type KeyboardEvent } from "react";
import { IconCrackedMoon, IconSun } from "@/components/ui/icons";
import { LockedNote } from "./locked-note";
import { PlayedCards } from "./played-cards";
import type { QuestHand } from "./use-quest-hand";

/** The lock closes after the cards have flown up (see PlayedCards). */
const LOCK_AFTER_PLAY = 520;

/**
 * The open hand takes focus as it appears, so the key that opened it never
 * lands on a card: a card needs a key press of its own.
 */
function focusHand(node: HTMLDivElement | null): void {
  node?.focus({ preventScroll: true });
}

/** A held key repeats; a repeat never plays a card. */
function ignoreRepeat(event: KeyboardEvent): void {
  if (event.repeat) {
    event.preventDefault();
  }
}

/**
 * Your quest cards, for a player on the team. Closed behind "Show my
 * cards", the same for every player. Open: Success and Fail, the same size
 * and dealt the same way; a Good player's Fail is disabled and says why.
 * Played: "Your card is played and locked." and no card, whichever it was.
 * Opening and playing are separate presses: the open hand is new elements,
 * focus moves to the hand itself, and a held key's repeats do nothing.
 */
export function QuestHandPanel({
  hand,
  mustSucceed,
}: {
  hand: QuestHand;
  /** Good players can only play Success. */
  mustSucceed: boolean;
}) {
  const hintId = useId();

  if (hand.played) {
    return (
      <div className="relative" data-hand="played">
        <LockedNote at={hand.fresh ? LOCK_AFTER_PLAY : 0}>
          Your card is played and locked.
        </LockedNote>
        {hand.fresh ? <PlayedCards /> : null}
      </div>
    );
  }

  if (!hand.open) {
    return (
      <div key="closed" className="flex flex-col gap-2" data-hand="closed">
        <button
          type="button"
          className="sl-btn sl-btn--primary w-full"
          aria-describedby={hintId}
          onClick={hand.show}
        >
          Show my cards
        </button>
        <p id={hintId} className="text-ink-muted text-center text-base">
          Make sure no one can see your screen.
        </p>
      </div>
    );
  }

  return (
    <div
      key="open"
      ref={focusHand}
      tabIndex={-1}
      role="group"
      aria-label="Your cards"
      className="flex items-stretch gap-3"
      data-hand="open"
    >
      <button
        type="button"
        className="sl-card sl-card--small sl-card--success sl-deal sl-seq"
        onKeyDown={ignoreRepeat}
        onClick={() => hand.playCard("success")}
      >
        <IconSun size={30} />
        <span className="sl-card__title">Success</span>
      </button>
      <button
        type="button"
        className="sl-card sl-card--small sl-card--fail sl-deal sl-deal--2 sl-seq"
        disabled={mustSucceed}
        onKeyDown={ignoreRepeat}
        onClick={() => hand.playCard("fail")}
      >
        <IconCrackedMoon size={30} />
        <span className="sl-card__title">Fail</span>
        {mustSucceed ? (
          <span className="text-[0.9375rem] leading-tight font-semibold">
            Good players can only play Success.
          </span>
        ) : null}
      </button>
    </div>
  );
}
