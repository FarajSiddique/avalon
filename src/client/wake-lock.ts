import { noSnapshot } from "./no-subscription";
import { useCallback, useSyncExternalStore } from "react";

interface Sentinel {
  readonly released: boolean;
  release: () => Promise<void>;
}

interface WakeLockApi {
  request: (type: "screen") => Promise<Sentinel>;
}

function wakeLockApi(): WakeLockApi | null {
  if (typeof navigator === "undefined" || !("wakeLock" in navigator)) {
    return null;
  }

  return navigator.wakeLock;
}

export function holdWakeLock(): () => void {
  const api = wakeLockApi();

  if (!api) {
    return () => {};
  }

  let sentinel: Sentinel | null = null;
  let requesting = false;
  let held = true;

  const take = () => {
    if (
      !held ||
      requesting ||
      (sentinel && !sentinel.released) ||
      document.visibilityState !== "visible"
    ) {
      return;
    }

    requesting = true;
    api
      .request("screen")
      .then((next) => {
        requesting = false;

        if (held) {
          sentinel = next;

          return;
        }

        return next.release();
      })
      .catch(() => {
        requesting = false;
      });
  };

  const onVisibility = () => {
    if (document.visibilityState === "visible") {
      take();
    } else {
      sentinel = null;
    }
  };

  document.addEventListener("visibilitychange", onVisibility);
  take();

  return () => {
    held = false;
    document.removeEventListener("visibilitychange", onVisibility);

    const current = sentinel;

    sentinel = null;
    current?.release().catch(() => {});
  };
}

export function useWakeLock(active: boolean): void {
  const hold = useCallback(
    () => (active ? holdWakeLock() : () => {}),
    [active],
  );

  useSyncExternalStore(hold, noSnapshot, noSnapshot);
}
