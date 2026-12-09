import { IconHourglass } from "@/components/ui/icons";
import "./turn-timer.css";

export function TimedOutMark() {
  return (
    <span className="sl-timed-out" data-timed-out="">
      <IconHourglass size={14} />
      timed out
    </span>
  );
}
