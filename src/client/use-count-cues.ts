import { useCallback, useState, useSyncExternalStore } from "react";
import { noSnapshot, noSubscription, noop } from "./no-subscription";
import { play, type CueName } from "./sound";

/**
 * Play `up` when `count` rises and `down` when it falls, once per change,
 * after the commit that shows it (others confirming, a phone going away).
 * The first value plays nothing: a page that loads late hears no news.
 */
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
