import type { GameView, PlayerId } from "@/shared/views";
import { IconCheck, IconDagger } from "@/components/ui/icons";
import { CutText } from "./cut-text";
import { knownEvilIds } from "./known-evil";

const LONG_NAME = 10;

export function TeamList({
  view,
  picked,
  onPick,
}: {
  view: GameView;
  picked: ReadonlyArray<PlayerId>;
  onPick?: (id: PlayerId) => void;
}) {
  const evil = knownEvilIds(view.you);

  return (
    <ul
      aria-label="Team"
      className={`mt-2 grid gap-1.5 lg:grid-cols-1 ${
        view.players.some((p) => p.name.length > LONG_NAME)
          ? "grid-cols-1"
          : "grid-cols-2"
      }`}
      data-team-list={onPick ? "pick" : "watch"}
    >
      {view.players.map((p) => {
        const chosen = picked.includes(p.id);
        const known = evil.has(p.id);
        const row = (
          <>
            <span className="sl-team-row__check" aria-hidden="true">
              {chosen ? <IconCheck size={16} /> : null}
            </span>
            <span
              className={
                known
                  ? "text-evil min-w-0 flex-1 truncate"
                  : "min-w-0 flex-1 truncate"
              }
              data-known-evil={known ? "" : undefined}
            >
              {known ? (
                <IconDagger size={14} className="mr-1 inline align-[-2px]" />
              ) : null}
              <CutText view={view} text={p.name} />
              {p.id === view.you.id ? (
                <span className="sr-only"> (you)</span>
              ) : null}
              {known ? <span className="sr-only">, Evil</span> : null}
            </span>
            {chosen ? (
              <span className="sl-team-row__chip sl-pop">Chosen</span>
            ) : null}
          </>
        );

        return (
          <li key={p.id}>
            {onPick ? (
              <button
                type="button"
                className="sl-team-row"
                aria-pressed={chosen}
                onClick={() => onPick(p.id)}
              >
                {row}
              </button>
            ) : (
              <span className="sl-team-row" data-chosen={chosen}>
                {row}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
