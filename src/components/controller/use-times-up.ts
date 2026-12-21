import { useTurnClock } from "@/client/use-turn-clock";
import type { GameView } from "@/shared/views";
import { timerStage } from "@/components/table/timer-words";

export function useTimesUp(view: GameView): boolean {
  const remaining = useTurnClock(view.turn);

  return remaining !== null && timerStage(remaining / 1000) === "zero";
}
