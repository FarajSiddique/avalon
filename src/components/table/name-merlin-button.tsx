import { useHoldConfirm } from "@/client/use-hold-confirm";
import { cssVars } from "@/client/css-vars";
import { IconTarget } from "@/components/ui/icons";

export function NameMerlinButton({
  label,
  disabled,
  onConfirm,
}: {
  label: string;
  disabled: boolean;
  onConfirm: () => void;
}) {
  const hold = useHoldConfirm({ disabled, onConfirm });
  const percent = Math.round(hold.progress * 100);

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        className="sl-btn sl-btn--primary sl-hold-confirm w-full"
        disabled={disabled}
        aria-label={label}
        aria-describedby="name-merlin-hint"
        data-holding={hold.holding ? "" : undefined}
        {...hold.holdProps}
        style={{
          ...hold.holdProps.style,
          ...cssVars({ "--hold-progress": `${percent}%` }),
        }}
      >
        <IconTarget size={18} />
        <span className="sl-hold-confirm__label">{label}</span>
        {hold.holding ? (
          <span className="sl-hold-confirm__still" aria-live="polite">
            Hold… {percent}%
          </span>
        ) : null}
      </button>
      <p
        id="name-merlin-hint"
        className="text-ink-muted text-center text-sm leading-snug"
      >
        Press and hold to confirm.
      </p>
    </div>
  );
}
