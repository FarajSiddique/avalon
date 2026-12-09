import { useId } from "react";
import { play } from "@/client/sound";
import { TURN_TIMER_SECONDS, type TurnTimer } from "@/shared/constants";
import {
  IconCheck,
  IconClock,
  IconRing,
  IconStar,
} from "@/components/ui/icons";
import {
  TIMER_LINE,
  TIMER_RULE,
  longTimer,
  shortTimer,
} from "@/components/table/timer-words";

const CHOICES: ReadonlyArray<TurnTimer> = [null, ...TURN_TIMER_SECONDS];

export function TurnTimerSetting({
  value,
  onChange,
  readOnly,
}: {
  value: TurnTimer;
  onChange: (timer: TurnTimer) => void;
  readOnly: boolean;
}) {
  const id = useId();
  const rule =
    value === null ? null : (
      <p className="text-ink-muted mt-2.5 flex items-start gap-2 text-base leading-snug">
        <IconStar size={18} className="mt-0.5 flex-none" />
        {TIMER_RULE}
      </p>
    );

  if (readOnly) {
    return (
      <div className="py-3" data-turn-timer-setting="">
        <div className="flex items-start gap-3">
          <span className="min-w-0 flex-1">
            <span className="text-ink flex items-center gap-2 text-[1.0625rem] font-bold">
              <IconClock size={18} className="text-ink-muted" />
              Turn timer
            </span>
            <span className="text-ink-muted mt-0.5 block text-base leading-snug">
              {TIMER_LINE}
            </span>
          </span>
          <span
            className={`inline-flex flex-none items-center gap-1 text-base font-bold ${value === null ? "text-ink-muted" : "text-accent"}`}
          >
            {value === null ? <IconRing size={16} /> : <IconCheck size={16} />}
            {longTimer(value)}
          </span>
        </div>
        {rule}
      </div>
    );
  }

  return (
    <div className="py-3" data-turn-timer-setting="">
      <fieldset aria-describedby={`${id}-line`}>
        <legend className="text-ink flex items-center gap-2 text-[1.0625rem] font-bold">
          <IconClock size={18} className="text-ink-muted" />
          Turn timer
        </legend>
        <p
          id={`${id}-line`}
          className="text-ink-muted mt-0.5 mb-2.5 text-base leading-snug"
        >
          {TIMER_LINE}
        </p>
        <div className="border-line-strong bg-well grid grid-cols-5 overflow-hidden rounded-full border">
          {CHOICES.map((choice) => {
            const checked = choice === value;

            return (
              <label
                key={String(choice)}
                className={`border-line relative flex min-h-12 cursor-pointer items-center justify-center gap-1 border-l text-[0.9375rem] font-bold whitespace-nowrap first:border-l-0 has-[:focus-visible]:outline-3 has-[:focus-visible]:-outline-offset-3 has-[:focus-visible]:outline-[var(--focus)] ${checked ? "bg-accent text-on-accent" : "text-ink"}`}
                data-timer-choice={choice ?? "off"}
              >
                <input
                  type="radio"
                  name={`${id}-timer`}
                  value={choice ?? "off"}
                  checked={checked}
                  aria-label={longTimer(choice)}
                  className="absolute inset-0 m-0 cursor-pointer opacity-0"
                  onChange={() => {
                    play("toggle-on");
                    onChange(choice);
                  }}
                />
                {checked ? <IconCheck size={15} /> : null}
                <span aria-hidden="true">{shortTimer(choice)}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {rule}
    </div>
  );
}
