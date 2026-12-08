import type { GameView } from "@/shared/views";
import { useHoldToReveal } from "@/client/use-hold-to-reveal";
import { IconDagger, IconEye, IconShield } from "@/components/ui/icons";
import {
  FINDINGS_COVERED,
  alignmentWord,
  findingRows,
  ladyTint,
} from "./lady-words";

export function LadyFindings({ view }: { view: GameView }) {
  const hold = useHoldToReveal();

  return (
    <button
      type="button"
      className="sl-lady-reveal sl-lady-reveal--small"
      aria-label={hold.revealed ? "Your findings" : FINDINGS_COVERED}
      data-lady-findings=""
      {...hold.holdProps}
    >
      {hold.revealed ? (
        <ul className="sl-lady-face w-full">
          {findingRows(view).map((row) => {
            const Shape = row.alignment === "good" ? IconShield : IconDagger;

            return (
              <li
                key={row.id}
                className="flex w-full items-center justify-between gap-2"
              >
                <span className="min-w-0 truncate font-bold">{row.name}</span>
                <span
                  className="sl-lady-pill text-sm"
                  style={ladyTint(row.alignment)}
                >
                  <Shape size={16} />
                  {alignmentWord(row.alignment)}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <span className="flex flex-col items-center gap-1.5">
          <IconEye size={20} className="text-ink-muted" />
          <span className="font-bold">{FINDINGS_COVERED}</span>
        </span>
      )}
    </button>
  );
}
