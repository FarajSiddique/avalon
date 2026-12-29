import { useCallback, useState, useSyncExternalStore } from "react";
import { noSnapshot, noSubscription } from "./no-subscription";
import { play } from "./sound";

const PHONE_QUERY = "(pointer: coarse)";
const SENT_MS = 2400;

type Sent = "copied" | "shared";

export interface RoomLink {
  shares: boolean;
  sent: Sent | null;
  refused: string | null;
  copies: number;
  send: () => Promise<void>;
}

function subscribePhone(change: () => void): () => void {
  const query = window.matchMedia(PHONE_QUERY);

  query.addEventListener("change", change);

  return () => query.removeEventListener("change", change);
}

function useShareSheet(): boolean {
  return useSyncExternalStore(
    subscribePhone,
    () => "share" in navigator && window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}

function roomLink(code: string): string {
  return new URL(`/room/${code}`, window.location.origin).href;
}

export function useRoomLink(code: string): RoomLink {
  const sheet = useShareSheet();
  const [sent, setSent] = useState<Sent | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [copies, setCopies] = useState(0);
  const clearLater = useCallback(() => {
    const timer = window.setTimeout(() => setSent(null), SENT_MS);

    return () => window.clearTimeout(timer);
  }, []);

  useSyncExternalStore(
    sent ? clearLater : noSubscription,
    noSnapshot,
    noSnapshot,
  );

  const done = (how: Sent) => {
    setSent(how);
    setRefused(null);
    setCopies((count) => count + 1);
    play("copy");
  };

  const send = async () => {
    const url = roomLink(code);

    if (sheet && !refused) {
      try {
        await navigator.share({ title: `Avalon room ${code}`, url });
        done("shared");

        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
      }
    }

    try {
      await navigator.clipboard.writeText(url);
    } catch {
      setSent(null);
      setRefused(url);

      return;
    }

    done("copied");
  };

  return { shares: sheet && !refused, sent, refused, copies, send };
}
