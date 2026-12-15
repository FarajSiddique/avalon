import type { MouseEvent, Ref } from "react";

function closeOnBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target === event.currentTarget) {
    event.currentTarget.close();
  }
}

export function AboutSheet({ ref }: { ref: Ref<HTMLDialogElement> }) {
  return (
    <dialog
      ref={ref}
      className="sl-sheet"
      aria-labelledby="about-sheet-title"
      onClick={closeOnBackdrop}
    >
      <form method="dialog" className="sl-panel sl-sheet__panel">
        <p className="sl-eyebrow">A note from the table</p>
        <h2
          id="about-sheet-title"
          className="font-display text-ink mt-1 mb-4 text-[1.625rem] leading-tight"
        >
          Made for the love of the game
        </h2>
        <div className="text-ink-muted space-y-3 text-[0.9375rem] leading-relaxed">
          <p>
            This Avalon is a fan-made, non-commercial project, built for the
            love of the game.
          </p>
          <p>
            Its rules follow The Resistance: Avalon tabletop game. Every scene,
            illustration and sound here is our own.
          </p>
          <p>
            We are not affiliated with or endorsed by the official publishers.
            All related trademarks and copyrights belong to their owners.
          </p>
        </div>
        <button type="submit" className="sl-btn sl-btn--ghost mt-6 w-full">
          Back to the fire
        </button>
      </form>
    </dialog>
  );
}
