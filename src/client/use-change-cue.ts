import { useCallback, useState, useSyncExternalStore } from "react";
import { noSnapshot, noSubscription, noop } from "./no-subscription";
import { play, type CueName } from "./sound";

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
