import { useCallback, useState, useSyncExternalStore } from "react";
import { noSnapshot, noSubscription, noop } from "./no-subscription";
import { play, type CueName } from "./sound";

export function useCountCues(
  count: number,
  up: CueName | null,
  down: CueName | null = null,
): void {
  const [heard, setHeard] = useState(count);
  const ring = useCallback(() => {
    const cue = count > heard ? up : down;

    if (cue) {
      play(cue);
    }

    setHeard(count);

    return noop;
  }, [count, heard, up, down]);

  useSyncExternalStore(
    count === heard ? noSubscription : ring,
    noSnapshot,
    noSnapshot,
  );
}
