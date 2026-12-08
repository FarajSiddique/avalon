import { useSyncExternalStore } from "react";

export const WIDE_QUERY = "(min-width: 1024px)";

function subscribe(change: () => void): () => void {
  const query = window.matchMedia(WIDE_QUERY);

  query.addEventListener("change", change);

  return () => query.removeEventListener("change", change);
}

export function useWide(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE_QUERY).matches,
    () => false,
  );
}
