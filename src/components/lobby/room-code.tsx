import { useCallback, useState, useSyncExternalStore } from "react";
import { noSnapshot, noSubscription } from "@/client/no-subscription";
import { play } from "@/client/sound";
import { cssVars } from "@/client/css-vars";
import { IconCheck, IconCopy, IconShare } from "@/components/ui/icons";

const PHONE_QUERY = "(pointer: coarse)";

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

export function RoomCode({ code }: { code: string }) {
  const sheet = useShareSheet();
  const [sent, setSent] = useState<"copied" | "shared" | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [copies, setCopies] = useState(0);
  const clearLater = useCallback(() => {
    const timer = window.setTimeout(() => setSent(null), 2400);

    return () => window.clearTimeout(timer);
  }, []);

  useSyncExternalStore(
    sent ? clearLater : noSubscription,
    noSnapshot,
    noSnapshot,
  );

  const done = (how: "copied" | "shared") => {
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

  const shares = sheet && !refused;

  const spoken = code.split("").join(" ");
  const label =
    sent === "copied"
      ? "Copied"
      : sent === "shared"
        ? "Shared"
        : shares
          ? "Share room link"
          : "Copy room link";

  return (
    <section
      aria-label="Room code"
      className="sl-panel flex flex-none flex-wrap items-center gap-x-3 py-1.5 pr-1.5 pl-4"
    >
      <div className="flex flex-col">
        <p className="sl-eyebrow whitespace-nowrap">Room code</p>
        <p
          key={copies}
          className="sl-code sl-code--compact font-display"
          aria-label={spoken}
          data-wave={copies > 0}
          data-testid="room-code"
        >
          {code.split("").map((letter, index) => (
            <span
              key={index}
              aria-hidden="true"
              className="sl-code__letter sl-seq"
              style={cssVars({ "--i": index })}
            >
              {letter}
            </span>
          ))}
        </p>
      </div>
      <button
        type="button"
        onClick={() => void send()}
        className="sl-btn sl-btn--ghost min-w-11 px-3"
        aria-label={label}
      >
        {sent ? (
          <IconCheck size={18} className="sl-pop sl-seq" />
        ) : shares ? (
          <IconShare size={18} />
        ) : (
          <IconCopy size={18} />
        )}
      </button>
      <p
        role="status"
        aria-live="polite"
        className={
          refused ? "text-ink-muted w-0 min-w-full pb-1.5 text-sm" : "sr-only"
        }
      >
        {refused ? (
          <>
            Couldn&rsquo;t copy. Copy this link:{" "}
            <span className="text-ink break-all select-all">{refused}</span>
          </>
        ) : sent ? (
          `${label} the link to room ${spoken}`
        ) : (
          ""
        )}
      </p>
    </section>
  );
}
