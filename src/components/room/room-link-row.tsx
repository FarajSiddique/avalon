import { useRoomLink } from "@/client/use-room-link";
import { IconCheck, IconCopy, IconShare } from "@/components/ui/icons";

export function RoomLinkRow({ code }: { code: string }) {
  const { shares, sent, refused, send } = useRoomLink(code);
  const spoken = code.split("").join(" ");
  const action = shares ? "Share link" : "Copy link";
  const sentWord = sent === "shared" ? "Shared" : "Copied";
  const ActionIcon = shares ? IconShare : IconCopy;

  return (
    <div className="sl-menu__row flex-wrap">
      <p className="min-w-0 flex-1">
        <span className="text-ink-muted block text-base leading-snug">
          Room code
        </span>
        <span
          className="sl-code block text-2xl"
          role="img"
          aria-label={spoken}
          data-testid="menu-room-code"
        >
          {code}
        </span>
      </p>
      <button
        type="button"
        className="sl-btn sl-btn--ghost min-h-11 gap-1.5 px-4 text-base"
        onClick={() => void send()}
      >
        {sent ? <IconCheck size={18} /> : <ActionIcon size={18} />}
        {sent ? sentWord : action}
      </button>
      <p
        role="status"
        aria-live="polite"
        className={refused ? "text-ink-muted w-full text-base" : "sr-only"}
      >
        {refused ? (
          <>
            Couldn&rsquo;t copy. Copy this link:{" "}
            <span className="text-ink break-all select-all">{refused}</span>
          </>
        ) : sent ? (
          `${sentWord} the link to room ${spoken}`
        ) : (
          ""
        )}
      </p>
    </div>
  );
}
