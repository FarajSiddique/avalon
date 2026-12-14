import { useCallback } from "react";
import type { GameView } from "@/shared/views";
import { IconDagger, IconShield } from "@/components/ui/icons";
import { rolesBySide, verdictLine, verdictTitle, yourLine } from "./end-words";

type GameOver = Extract<GameView["phase"], { name: "game_over" }>;

export function GameOverPanel({
  view,
  phase,
  verdict,
  turned,
  moving,
  land = false,
}: {
  view: GameView;
  phase: GameOver;
  verdict: boolean;
  turned: boolean;
  moving: boolean;
  land?: boolean;
}) {
  const motion = moving ? "running" : "still";
  const focus = useCallback((heading: HTMLHeadingElement | null) => {
    heading?.focus({ preventScroll: true });
  }, []);

  if (!verdict) {
    return (
      <p
        className="text-base leading-snug"
        data-verdict="pending"
        data-motion={motion}
      >
        The game is over.
      </p>
    );
  }

  const good = phase.winner === "good";

  return (
    <div
      data-verdict={phase.winner}
      data-reason={phase.reason}
      data-motion={motion}
    >
      <h2
        ref={land ? focus : undefined}
        tabIndex={-1}
        data-verdict-heading=""
        className={`font-display sl-rise flex items-center gap-2 text-2xl leading-tight font-medium ${good ? "text-good" : "text-evil"}`}
      >
        {good ? <IconShield size={26} /> : <IconDagger size={26} />}
        <span className="text-ink">{verdictTitle(phase.winner)}</span>
      </h2>
      <p className="mt-1 text-base leading-snug" data-verdict-line="">
        {verdictLine(view, phase)}
      </p>
      <p className="mt-1 text-base leading-snug font-bold" data-your-line="">
        {yourLine(view, phase)}
      </p>
      {turned ? (
        <section className="sl-rise mt-3" aria-label="Every role">
          <h3 className="sl-eyebrow">Every role</h3>
          <ul className="mt-1.5 flex flex-col gap-1.5" data-roles="">
            {rolesBySide(view, phase).map((side) => (
              <li
                key={side.alignment}
                className="flex items-start gap-2 text-base leading-snug"
                data-side={side.alignment}
              >
                <span
                  className={`mt-0.5 ${side.alignment === "good" ? "text-good" : "text-evil"}`}
                >
                  {side.alignment === "good" ? (
                    <IconShield size={18} />
                  ) : (
                    <IconDagger size={18} />
                  )}
                </span>
                <span>{side.line}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
