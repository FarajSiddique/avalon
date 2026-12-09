import { useId, type KeyboardEvent } from "react";
import { IconCrackedMoon, IconSun } from "@/components/ui/icons";
import { LockedNote } from "./locked-note";
import { PlayedCards } from "./played-cards";
import type { QuestHand } from "./use-quest-hand";

const LOCK_AFTER_PLAY = 520;

function focusHand(node: HTMLDivElement | null): void {
  node?.focus({ preventScroll: true });
}

function ignoreRepeat(event: KeyboardEvent): void {
  if (event.repeat) {
    event.preventDefault();
  }
}

export function QuestHandPanel({
  hand,
  mustSucceed,
  disabled = false,
}: {
  hand: QuestHand;
  mustSucceed: boolean;
  disabled?: boolean;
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
          disabled={disabled}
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
        disabled={disabled}
        onKeyDown={ignoreRepeat}
        onClick={() => hand.playCard("success")}
      >
        <IconSun size={30} />
        <span className="sl-card__title">Success</span>
      </button>
      <button
        type="button"
        className="sl-card sl-card--small sl-card--fail sl-deal sl-deal--2 sl-seq"
        disabled={mustSucceed || disabled}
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
