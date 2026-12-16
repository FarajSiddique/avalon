import { useState, useSyncExternalStore } from "react";
import type { RoomCode } from "@/shared/views";
import { WatchClient } from "./watch-client";
import type { WatchSnapshot } from "./watch-state";

export interface UseWatch extends WatchSnapshot {
  start: () => void;
}

export function useWatch(code: RoomCode): UseWatch {
  const [client] = useState(() => new WatchClient(code));

  const snapshot = useSyncExternalStore(
    client.subscribe,
    client.getSnapshot,
    client.getServerSnapshot,
  );

  return { ...snapshot, start: client.start };
}
