import type { GameView } from "@/shared/views";
import type { LadyLineReveal } from "./use-table-reveal";
import { ladyLineWords } from "./lady-words";

export function LadyLineCard({
  view,
  reveal,
}: {
  view: GameView;
  reveal: LadyLineReveal;
}) {
  const words = ladyLineWords(view, reveal, reveal.uses);

  return (
    <div className="sl-lady-line sl-rise mb-3" data-lady-line="">
      <div role="status">
        <p className="text-base leading-snug font-bold">{words.said}</p>
        <p className="text-ink-muted text-base leading-snug">{words.passes}</p>
        {words.yours ? (
          <p className="text-accent-cool mt-1 text-base leading-snug font-bold">
            {words.yours}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        className="sl-btn sl-btn--ghost mt-2 w-full"
        onClick={reveal.close}
      >
        Continue
      </button>
    </div>
  );
}
