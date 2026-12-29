import { useRoomLink } from "@/client/use-room-link";
import { cssVars } from "@/client/css-vars";
import { IconCheck, IconCopy, IconShare } from "@/components/ui/icons";

export function RoomCode({ code }: { code: string }) {
  const { shares, sent, refused, copies, send } = useRoomLink(code);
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
