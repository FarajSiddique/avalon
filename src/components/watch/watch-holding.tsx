export function WatchHolding({ code }: { code: string }) {
  return (
    <div
      className="sl-panel sl-rise sl-seq flex w-full max-w-[60rem] flex-col gap-5 p-8 lg:p-12"
      role="status"
      aria-live="polite"
    >
      <p className="sl-eyebrow">The big screen</p>
      <h1 className="sl-watch-title">The game is on.</h1>
      <p className="sl-watch-status text-ink-muted">
        Room <span data-testid="room-code">{code}</span>
      </p>
    </div>
  );
}
