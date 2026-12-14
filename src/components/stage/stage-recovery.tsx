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
      className="pointer-events-none absolute top-[calc(2.75rem+0.625rem-6px+44px+0.375rem)] right-4 z-40 flex max-w-[12.5rem] flex-col items-end gap-1.5 text-right lg:top-6 lg:right-[29rem]"
    >
      <p className="bg-well border-line-strong rounded-full border px-3 py-1 text-[0.8125rem] leading-tight font-bold">
        {stalled ? "3D table still away" : "Bringing the table back"}
      </p>
      <p className="sr-only">
        {stalled
          ? "The game still works and your seat is kept."
          : "Your device reset its graphics. The game goes on."}
      </p>
      {stalled ? (
        <button
          type="button"
          className="sl-btn sl-btn--primary pointer-events-auto px-5 [--button-height:2.75rem]"
          onClick={reloadTable}
        >
          Reload table
        </button>
      ) : null}
    </section>
  );
}
