import { useCallback, useSyncExternalStore } from "react";
import { noSnapshot, noop } from "./no-subscription";

/**
 * While `title` is set, the tab shows it whenever the page is hidden, so a
 * player watching the video call sees that it is their turn. The page's own
 * title comes back when the tab is shown again, when `title` becomes null
 * (the turn is done) or when the screen goes. Held as a subscription: set
 * up after the commit, undone on clean-up.
 */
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
