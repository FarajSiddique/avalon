import type { WatchTableView } from "@/shared/views";
import { IconDagger, IconShield } from "@/components/ui/icons";
import {
  rolesBySide,
  verdictLine,
  verdictTitle,
} from "@/components/table/end-words";
import type { GameOverPhase } from "@/components/table/timelines";

export function WatchEnding({
  view,
  phase,
  verdict,
  turned,
  moving,
}: {
  view: WatchTableView;
  phase: GameOverPhase;
  verdict: boolean;
  turned: boolean;
  moving: boolean;
}) {
  const motion = moving ? "running" : "still";

  if (!verdict) {
    return (
      <p className="sl-watch-line" data-verdict="pending" data-motion={motion}>
        The game is over.
      </p>
    );
  }

  const good = phase.winner === "good";

  return (
    <div
      className="flex flex-col gap-4"
      data-verdict={phase.winner}
      data-reason={phase.reason}
      data-motion={motion}
    >
      <h2
        className={`sl-watch-head sl-rise flex items-center gap-3 ${good ? "text-good" : "text-evil"}`}
      >
        {good ? (
          <IconShield className="sl-watch-icon" />
        ) : (
          <IconDagger className="sl-watch-icon" />
        )}
        <span className="text-ink">{verdictTitle(phase.winner)}</span>
      </h2>
      <p className="sl-watch-line" data-verdict-line="">
        {verdictLine(view, phase)}
      </p>
      {turned ? (
        <section
          className="sl-rise flex flex-col gap-3"
          aria-label="Every role"
        >
          <h3 className="sl-watch-eyebrow">Every role</h3>
          <ul className="flex flex-col gap-3" data-roles="">
            {rolesBySide(view, phase).map((side) => (
              <li
                key={side.alignment}
                className="sl-watch-line flex items-start gap-3"
                data-side={side.alignment}
              >
                <span
                  className={`mt-1 ${side.alignment === "good" ? "text-good" : "text-evil"}`}
                >
                  {side.alignment === "good" ? (
                    <IconShield className="sl-watch-icon" />
                  ) : (
                    <IconDagger className="sl-watch-icon" />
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
