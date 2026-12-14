import type { Alignment } from "@/shared/roles";

export function EndingSky({
  winner,
  playing,
}: {
  winner: Alignment;
  playing: boolean;
}) {
  return (
    <div
      className="sl-ending"
      data-ending={winner}
      data-playing={playing ? "" : undefined}
      aria-hidden="true"
    >
      {winner === "good" ? (
        <>
          <span className="sl-ending__dawn" />
          <span className="sl-ending__pale" />
          <span className="sl-ending__fall" />
          <span className="sl-ending__fall" />
          <span className="sl-ending__fall" />
        </>
      ) : (
        <>
          <span className="sl-ending__veil" />
          <span className="sl-ending__moon">
            <span className="sl-ending__shadow" />
            <span className="sl-ending__ring" />
          </span>
        </>
      )}
    </div>
  );
}
