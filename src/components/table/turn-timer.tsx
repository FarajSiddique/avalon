import { cssVars } from "@/client/css-vars";
import { IconHourglass, IconHourglassFilled } from "@/components/ui/icons";
import { clockText, timerStage } from "./timer-words";
import "./turn-timer.css";

export interface TurnTimerProps {
  remaining: number;
  total: number;
  label: string;
  stepped: boolean;
}

export function TurnTimer({
  remaining,
  total,
  label,
  stepped,
  id,
  bare = false,
}: TurnTimerProps & { id?: string; bare?: boolean }) {
  const seconds = Math.ceil(remaining / 1000);
  const stage = timerStage(seconds);
  const clock = clockText(seconds);
  const left = stepped ? seconds * 1000 : remaining;
  const fraction = total > 0 ? Math.min(1, left / total) : 0;
  const Glass = stage === "last" ? IconHourglassFilled : IconHourglass;
  const Root = bare ? "span" : "div";

  return (
    <Root
      id={id}
      className={bare ? "sl-turn-timer sl-turn-timer--bare" : "sl-turn-timer"}
      role="timer"
      aria-live="off"
      aria-label={`${clock} ${label}`}
      data-turn-timer={stage}
      data-stepped={stepped ? "" : undefined}
      style={cssVars({ "--timer-left": String(fraction) })}
    >
      <Glass size={20} className="sl-turn-timer__glass" />
      <span className="sl-turn-timer__clock" data-timer-clock="">
        {clock}
      </span>
      <span className="sl-turn-timer__label" data-timer-label="">
        {label}
      </span>
      <span className="sl-turn-timer__track" aria-hidden="true">
        <span className="sl-turn-timer__left" />
      </span>
    </Root>
  );
}
