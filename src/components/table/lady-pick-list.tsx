import { useId } from "react";
import type { GameView, PlayerId } from "@/shared/views";
import { IconEye, IconLock } from "@/components/ui/icons";
import { ladyRows, type LadyPhase } from "./lady-words";

export function LadyPickList({
  view,
  phase,
  pickId,
  disabled,
  onPick,
}: {
  view: GameView;
  phase: LadyPhase;
  pickId: PlayerId | null;
  disabled: boolean;
  onPick: (id: PlayerId) => void;
}) {
  const label = useId();

  return (
    <div className="mt-2">
      <p id={label} className="text-ink-muted text-sm font-bold">
        Who will you examine?
      </p>
      <ul
        aria-labelledby={label}
        className="mt-1.5 grid grid-cols-2 gap-1.5 lg:grid-cols-1"
        data-lady-rows=""
      >
        {ladyRows(view, phase).map((row) => {
          const chosen = row.id === pickId;

          return (
            <li key={row.id}>
              <button
                type="button"
                className="sl-lady-row"
                data-lady-row={row.id}
                aria-pressed={row.reason ? undefined : chosen}
                aria-disabled={row.reason || disabled ? true : undefined}
                onClick={() => {
                  if (!row.reason && !disabled) {
                    onPick(row.id);
                  }
                }}
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{row.name}</span>
                  {row.reason ? (
                    <span className="text-ink-muted text-sm leading-snug font-normal">
                      {row.reason}
                    </span>
                  ) : null}
                </span>
                {row.reason ? (
                  <IconLock size={16} className="text-ink-muted" />
                ) : null}
                {chosen ? (
                  <span className="sl-lady-chip">
                    <IconEye size={14} />
                    Chosen
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
