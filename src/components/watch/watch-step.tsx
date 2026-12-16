import type { StepLine } from "./watch-game-words";

export function WatchStep({ lines }: { lines: ReadonlyArray<StepLine> }) {
  return (
    <div className="flex flex-col gap-3" role="status" aria-live="polite">
      {lines.map((line) =>
        line.strong ? (
          <p
            key={line.key}
            className="sl-watch-count"
            data-watch-line={line.key}
          >
            {line.text}
          </p>
        ) : (
          <p
            key={line.key}
            className="sl-watch-line"
            data-muted={line.muted ? "" : undefined}
            data-watch-line={line.key}
          >
            {line.text}
          </p>
        ),
      )}
    </div>
  );
}
