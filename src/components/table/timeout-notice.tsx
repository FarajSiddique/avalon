import type { ReactNode } from "react";
import { IconHourglassFilled } from "@/components/ui/icons";
import "./turn-timer.css";

export function TimeoutNotice({
  kind,
  line,
  detail,
  children,
}: {
  kind: "vote" | "quest" | "lead";
  line: string;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <div className="sl-timeout-notice" data-timeout-notice={kind}>
      <IconHourglassFilled size={20} className="sl-timeout-notice__glass" />
      <div className="min-w-0 flex-1">
        <p className="text-base leading-snug font-bold">{line}</p>
        {detail ? (
          <p className="text-ink-muted mt-0.5 text-base leading-snug">
            {detail}
          </p>
        ) : null}
        {children}
      </div>
    </div>
  );
}
