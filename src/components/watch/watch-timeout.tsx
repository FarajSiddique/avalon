import { IconHourglassFilled } from "@/components/ui/icons";
import "@/components/table/turn-timer.css";

export function WatchTimeout({
  kind,
  line,
  detail,
}: {
  kind: "vote" | "quest" | "lead";
  line: string;
  detail?: string;
}) {
  return (
    <div className="sl-timeout-notice" data-timeout-notice={kind}>
      <IconHourglassFilled className="sl-watch-icon sl-timeout-notice__glass mt-1" />
      <div className="min-w-0 flex-1">
        <p className="sl-watch-line font-bold">{line}</p>
        {detail ? (
          <p className="sl-watch-line text-ink-muted mt-1">{detail}</p>
        ) : null}
      </div>
    </div>
  );
}
