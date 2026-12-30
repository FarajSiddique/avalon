import { useCallback, useState, useSyncExternalStore } from "react";
import { noop } from "@/client/no-subscription";
import type { GameView } from "@/shared/views";
import { viewAt } from "@/components/table/shown-view";
import {
  controllerHold,
  firstHold,
  stepShown,
  type HeldStep,
  type LadyAnswer,
} from "./controller-hold";

const arrivals = new WeakMap<GameView, number>();

function arrivedAt(view: GameView): number {
  const known = arrivals.get(view);

  if (known !== undefined) {
    return known;
  }

  const now = performance.now();

  arrivals.set(view, now);

  return now;
}

export interface Held extends HeldStep {
  answer: LadyAnswer | null;
  shown: GameView;
  dismissAnswer: () => void;
}

export function heldUntil(until: number): (change: () => void) => () => void {
  return (change) => {
    if (until <= performance.now()) {
      return noop;
    }

    let timer = 0;

    const wake = () => {
      const left = until - performance.now();

      if (left > 0) {
        timer = window.setTimeout(wake, Math.ceil(left));
      } else {
        change();
      }
    };

    timer = window.setTimeout(wake, Math.ceil(until - performance.now()));
    document.addEventListener("visibilitychange", change);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", change);
    };
  };
}

export function useControllerHold(view: GameView, link: number): Held {
  const [hold, setHold] = useState(() => firstHold(view, link));
  let current = hold;

  if (hold.seen !== view || hold.link !== link) {
    current = controllerHold(hold, view, link, arrivedAt(view));
    setHold(current);
  }

  const { until } = current;
  const subscribe = useCallback(
    (change: () => void) => heldUntil(until)(change),
    [until],
  );
  const holding = useSyncExternalStore(
    subscribe,
    () => performance.now() < until,
    () => false,
  );
  const dismissAnswer = useCallback(
    () => setHold((h) => (h.answer ? { ...h, answer: null } : h)),
    [],
  );
  const step = stepShown(current, view, holding);

  return {
    ...step,
    answer: current.answer,
    shown: viewAt(view, holding ? current.before : null),
    dismissAnswer,
  };
}
