import { useReducedMotion } from "@/client/use-reduced-motion";
import { useTurnClock } from "@/client/use-turn-clock";
import type { GameView } from "@/shared/views";
import { TurnTimer } from "@/components/table/turn-timer";
import { timerLabel, type TimedStep } from "@/components/table/timer-words";

export function ActTimer({ view, step }: { view: GameView; step: TimedStep }) {
  const remaining = useTurnClock(view.turn);
  const stepped = useReducedMotion();
  const total = (view.settings.turnTimer ?? 0) * 1000;

  if (remaining === null || total <= 0) {
    return null;
  }

  return (
    <TurnTimer
      remaining={remaining}
      total={total}
      label={timerLabel(view, step, true, remaining / 1000)}
      stepped={stepped}
    />
  );
}
