import type { GameView, PlayerId } from "@/shared/views";
import { IconCheck } from "@/components/ui/icons";
import { CutText } from "./cut-text";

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
        const row = (
          <>
            <span className="sl-team-row__check" aria-hidden="true">
              {chosen ? <IconCheck size={16} /> : null}
            </span>
            <span className="min-w-0 flex-1 truncate">
              <CutText view={view} text={p.name} />
              {p.id === view.you.id ? (
                <span className="sr-only"> (you)</span>
              ) : null}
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
