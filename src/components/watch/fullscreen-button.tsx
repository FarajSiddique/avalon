import { useFullscreen } from "@/client/use-fullscreen";
import { IconExpand } from "@/components/ui/icons";

export function FullscreenButton({
  labelled = false,
  className = "",
}: {
  labelled?: boolean;
  className?: string;
}) {
  const { active, available, toggle } = useFullscreen();

  if (!available) {
    return null;
  }

  return (
    <button
      type="button"
      className={`sl-btn sl-btn--ghost px-5 ${className}`}
      aria-pressed={active}
      aria-keyshortcuts="F"
      onClick={toggle}
    >
      <IconExpand size={18} />
      {active ? "Leave full screen" : "Full screen"}
      {labelled ? <span className="text-ink-muted">(F)</span> : null}
    </button>
  );
}
