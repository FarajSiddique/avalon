import { useCallback, useState, useSyncExternalStore } from "react";
import { noSnapshot, noSubscription, noop } from "./no-subscription";
import { play, type CueName } from "./sound";

export function useChangeCue(
  key: string,
  link: number,
  cue: CueName | null,
): void {
  const [heard, setHeard] = useState({ key, link });
  const ring = useCallback(() => {
    if (cue && link === heard.link) {
      play(cue);
    }

    setHeard({ key, link });

    return noop;
  }, [key, link, heard, cue]);

  useSyncExternalStore(
    key === heard.key && link === heard.link ? noSubscription : ring,
    noSnapshot,
    noSnapshot,
  );
}
