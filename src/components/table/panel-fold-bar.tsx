import { useId } from "react";
import type { GameView } from "@/shared/views";
import { IconChevronDown } from "@/components/ui/icons";
import { CutText } from "./cut-text";
import { TurnTimer, type TurnTimerProps } from "./turn-timer";
import "./panel-fold-bar.css";

export function PanelFoldBar({
  view,
  name,
  controls,
  folded,
  yours,
  onToggle,
  timer,
  title,
  state,
}: {
  view: GameView;
  name: string;
  controls: string;
  folded: boolean;
  yours: boolean;
  onToggle: () => void;
  timer: TurnTimerProps | null;
  title: string;
  state: string;
}) {
  const describedId = useId();

  return (
    <button
      type="button"
      className="sl-panel-fold"
      data-panel-fold={folded ? "folded" : "open"}
      data-yours={yours ? "" : undefined}
      aria-expanded={!folded}
      aria-controls={controls}
      aria-label={`${folded ? "Show" : "Hide"} ${name}`}
      aria-describedby={describedId}
      onClick={onToggle}
    >
      {timer ? (
        <TurnTimer {...timer} id={describedId} bare />
      ) : (
        <span id={describedId} className="sl-panel-fold__line">
          <span className="text-ink font-bold">
            <CutText view={view} text={title} />
          </span>
          {" · "}
          <CutText view={view} text={state} />
        </span>
      )}
      {folded && yours ? (
        <span className="sl-panel-fold__yours">Your turn</span>
      ) : null}
      <span className="sl-panel-fold__word">
        {folded ? "Show" : "Hide"}
        <IconChevronDown size={18} className="sl-panel-fold__chevron" />
      </span>
    </button>
  );
}
