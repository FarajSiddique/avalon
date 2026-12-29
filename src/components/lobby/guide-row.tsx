import { IconArrowRight } from "@/components/ui/icons";

export function GuideRow({ onOpen }: { onOpen: () => void }) {
  return (
    <div className="sl-disclosure" data-section="guide">
      <h2>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={onOpen}
          className="sl-disclosure__summary"
        >
          <span className="font-display min-w-0 flex-1 text-xl leading-tight font-medium">
            How to play
          </span>
          <IconArrowRight size={20} className="flex-none" />
        </button>
      </h2>
    </div>
  );
}
