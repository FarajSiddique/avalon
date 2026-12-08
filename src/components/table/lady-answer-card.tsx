import type { Alignment } from "@/shared/roles";
import type { GameView, PlayerId } from "@/shared/views";
import { useHoldToReveal } from "@/client/use-hold-to-reveal";
import { IconEye } from "@/components/ui/icons";
import { LadyAnswerFace } from "./lady-answer-face";
import { answerWords, ladyTint } from "./lady-words";

export function LadyAnswerCard({
  view,
  targetId,
  alignment,
}: {
  view: GameView;
  targetId: PlayerId;
  alignment: Alignment;
}) {
  const hold = useHoldToReveal();
  const words = answerWords(view, targetId);
  const name = view.players.find((p) => p.id === targetId)?.name ?? "Unknown";

  return (
    <div data-lady-layer="">
      <p className="sl-eyebrow">For your eyes only</p>
      <h2 className="font-display text-xl leading-tight font-medium">
        The Lady&rsquo;s answer
      </h2>
      <button
        type="button"
        className="sl-lady-reveal mt-2"
        aria-label={hold.revealed ? undefined : words.covered}
        {...hold.holdProps}
        style={
          hold.revealed
            ? { ...hold.holdProps.style, ...ladyTint(alignment) }
            : hold.holdProps.style
        }
      >
        {hold.revealed ? (
          <LadyAnswerFace name={name} alignment={alignment} />
        ) : (
          <span className="flex flex-col items-center gap-1.5">
            <IconEye size={20} className="text-ink-muted" />
            <span className="font-bold">{words.covered}</span>
          </span>
        )}
      </button>
      <p className="text-ink-muted mt-2 text-base leading-snug">
        Only you know this. You can tell the table, keep it to yourself, or
        bluff.
      </p>
      <p className="mt-1 text-base leading-snug font-bold">{words.passes}</p>
    </div>
  );
}
