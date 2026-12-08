import { useCallback, useSyncExternalStore } from "react";
import { noSnapshot, noop } from "./no-subscription";

export function useTurnTitle(title: string | null): void {
  const hold = useCallback(() => {
    if (!title) {
      return noop;
    }

    const own = document.title;

    const apply = () => {
      document.title = document.visibilityState === "hidden" ? title : own;
    };

    apply();
    document.addEventListener("visibilitychange", apply);

    return () => {
      document.removeEventListener("visibilitychange", apply);
      document.title = own;
    };
  }, [title]);

  useSyncExternalStore(hold, noSnapshot, noSnapshot);
}
