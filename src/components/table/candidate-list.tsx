import type { GameView, PlayerId } from "@/shared/views";
import { IconTarget } from "@/components/ui/icons";
import { CutText } from "./cut-text";

export function CandidateList({
  view,
  candidateIds,
  pickId,
  disabled,
  onPick,
}: {
  view: GameView;
  candidateIds: ReadonlyArray<PlayerId>;
  pickId: PlayerId | null;
  disabled: boolean;
  onPick: (id: PlayerId) => void;
}) {
  return (
    <ul
      aria-label="Candidates"
      className="mt-2 grid grid-cols-2 gap-1.5 lg:grid-cols-1"
      data-candidates=""
    >
      {candidateIds.map((id) => {
        const player = view.players.find((p) => p.id === id);
        const named = id === pickId;

        return (
          <li key={id}>
            <button
              type="button"
              className="sl-team-row"
              aria-pressed={named}
              data-named={named}
              disabled={disabled}
              onClick={() => onPick(id)}
            >
              <span className="sl-team-row__check" aria-hidden="true">
                {named ? <IconTarget size={16} /> : null}
              </span>
              <span className="min-w-0 flex-1 truncate">
                <CutText view={view} text={player?.name ?? "Unknown"} />
              </span>
              {named ? (
                <span className="sl-team-row__chip sl-pop text-fail">
                  Named
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
