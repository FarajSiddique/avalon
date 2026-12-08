import { cssVars } from "@/client/css-vars";
import type { Alignment } from "@/shared/roles";

export function EndingSky({
  winner,
  playing,
  at = 0,
}: {
  winner: Alignment;
  playing: boolean;
  at?: number;
}) {
  return (
    <div
      className="sl-ending"
      data-ending={winner}
      data-playing={playing ? "" : undefined}
      style={cssVars({ "--ending-at": `${at}ms` })}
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
