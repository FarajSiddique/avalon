import type { GameView } from "@/shared/views";
import { IconMirror } from "@/components/ui/icons";
import { RECORD_EMPTY, recordRows } from "./lady-words";

export function LadyRecord({ view }: { view: GameView }) {
  const rows = recordRows(view);

  return (
    <section aria-label="The Lady's record" data-lady-record="">
      {rows.length === 0 ? (
        <p className="text-ink-muted text-base">{RECORD_EMPTY}</p>
      ) : (
        <ol className="mt-1">
          {rows.map((row) => (
            <li
              key={row.quest}
              className="border-line flex items-center gap-2 border-t border-dashed py-2 text-base first:border-t-0"
            >
              <span className="text-ink-muted min-w-[6.5rem] flex-none">
                {row.quest}
              </span>
              <IconMirror size={16} className="text-accent-cool" />
              <span className="min-w-0">{row.line}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
