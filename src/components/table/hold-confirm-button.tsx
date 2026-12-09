import { useId, type ReactNode } from "react";
import { useHoldConfirm } from "@/client/use-hold-confirm";
import { cssVars } from "@/client/css-vars";

const HOLD_MS = 1000;

export function HoldConfirmButton({
  label,
  icon,
  disabled,
  tone = "fail",
  onConfirm,
}: {
  label: string;
  icon: ReactNode;
  disabled: boolean;
  tone?: "fail" | "lady";
  onConfirm: () => void;
}) {
  const hold = useHoldConfirm({ duration: HOLD_MS, disabled, onConfirm });
  const percent = Math.round(hold.progress * 100);
  const hint = useId();

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        className="sl-btn sl-btn--primary sl-hold-confirm w-full"
        disabled={disabled}
        aria-label={label}
        aria-describedby={hint}
        data-tone={tone}
        data-holding={hold.holding ? "" : undefined}
        {...hold.holdProps}
        style={{
          ...hold.holdProps.style,
          ...cssVars({ "--hold-duration": `${HOLD_MS}ms` }),
        }}
      >
        {icon}
        <span className="sl-hold-confirm__label">{label}</span>
        <span className="sl-hold-confirm__fill" aria-hidden="true">
          {icon}
          <span>{label}</span>
        </span>
        {hold.holding ? (
          <span className="sl-hold-confirm__still" aria-live="polite">
            Hold… {percent}%
          </span>
        ) : null}
      </button>
      <p id={hint} className="text-ink-muted text-center text-sm leading-snug">
        Press and hold to confirm.
      </p>
    </div>
  );
}
