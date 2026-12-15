import { useCallback, useState, useSyncExternalStore } from "react";
import { noSnapshot, noSubscription, noop } from "./no-subscription";
import { play, type CueName } from "./sound";

export function countCue(
  heard: { count: number; link: number },
  now: { count: number; link: number },
  up: CueName | null,
  down: CueName | null,
): CueName | null {
  if (now.link !== heard.link || now.count === heard.count) {
    return null;
  }

  return now.count > heard.count ? up : down;
}

export function useCountCues(
  count: number,
  link: number,
  up: CueName | null,
  down: CueName | null = null,
): void {
  const [heard, setHeard] = useState({ count, link });
  const ring = useCallback(() => {
    const cue = countCue(heard, { count, link }, up, down);

    if (cue) {
      play(cue, { index: Math.max(0, count - 1) });
    }

    setHeard({ count, link });

    return noop;
  }, [count, link, heard, up, down]);

  useSyncExternalStore(
    count === heard.count && link === heard.link ? noSubscription : ring,
    noSnapshot,
    noSnapshot,
  );
}
