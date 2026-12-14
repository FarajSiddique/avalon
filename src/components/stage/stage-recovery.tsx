import { useStore } from "zustand";
import { useStageStore } from "./stage-context";

export function StageRecovery() {
  const store = useStageStore();
  const status = useStore(store, (s) => s.status);
  const reloadTable = useStore(store, (s) => s.reloadTable);

  if (status !== "lost" && status !== "stalled") {
    return null;
  }

  const stalled = status === "stalled";

  return (
    <section
      role="status"
      data-stage-recovery={status}
      className="sl-panel fixed inset-x-4 top-[10.5rem] z-40 mx-auto max-w-[26rem] p-3 text-center lg:top-[6.25rem] lg:p-4"
    >
      <p className="font-display text-[1.125rem] leading-tight font-medium lg:text-[1.25rem]">
        {stalled ? "The 3D table is still away" : "Bringing the table back"}
      </p>
      <p className="text-ink-muted mt-1 text-[0.875rem] leading-snug lg:text-[0.9375rem]">
        {stalled
          ? "The game below still works. Your seat is kept."
          : "Your device reset its graphics. The game goes on below."}
      </p>
      {stalled ? (
        <button
          type="button"
          className="sl-btn sl-btn--primary mt-3 w-full"
          onClick={reloadTable}
        >
          Reload table
        </button>
      ) : null}
    </section>
  );
}
