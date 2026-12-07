import { useCallback, useState, useSyncExternalStore } from "react";
import { noSnapshot, noSubscription, noop } from "./no-subscription";
import { play, type CueName } from "./sound";

/**
 * Play `cue` once when `key` changes (a new step opening), after the commit
 * that shows it. The first key plays nothing: a page that loads mid-step
 * hears no news. A null cue marks the change as heard without a sound.
 */
export function useChangeCue(key: string, cue: CueName | null): void {
  const [heard, setHeard] = useState(key);
  const ring = useCallback(() => {
    if (cue) {
      play(cue);
    }

    setHeard(key);

    return noop;
  }, [key, cue]);

  useSyncExternalStore(
    key === heard ? noSubscription : ring,
    noSnapshot,
    noSnapshot,
  );
}
