import type { RoomNotice } from "@/client/room-client";
import { IconCrown, IconDoor } from "@/components/ui/icons";

export function HostNotice({
  notice,
  onDone,
}: {
  notice: RoomNotice | null;
  onDone: () => void;
}) {
  const Icon = notice?.kind === "ended" ? IconDoor : IconCrown;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-3 z-40 flex justify-center px-4"
    >
      {notice ? (
        <p
          key={notice.id}
          data-testid="notice"
          className="sl-panel sl-toast inline-flex items-center gap-2 px-4 py-2.5 text-base font-bold"
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget) {
              onDone();
            }
          }}
        >
          <Icon size={18} className="text-accent flex-none" />
          {notice.text}
        </p>
      ) : null}
    </div>
  );
}
