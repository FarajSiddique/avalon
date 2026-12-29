import { useCallback, useId } from "react";
import { GuideContent } from "./guide-content";
import type { GuideRoom } from "./guide-room";

export function GuideSheet({
  room,
  onClose,
  afterClose,
}: {
  room: GuideRoom;
  onClose: () => void;
  afterClose?: () => void;
}) {
  const titleId = useId();

  const show = useCallback(
    (dialog: HTMLDialogElement | null) => {
      if (!dialog) {
        return;
      }

      if (!dialog.open) {
        dialog.showModal();
      }

      return () => {
        dialog.close();

        if (afterClose) {
          queueMicrotask(afterClose);
        }
      };
    },
    [afterClose],
  );

  return (
    <dialog
      ref={show}
      className="sl-sheet sm:max-w-[36rem]"
      aria-labelledby={titleId}
      data-testid="guide-sheet"
      onClose={(event) => {
        if (!event.currentTarget.open) {
          onClose();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          event.currentTarget.close();
        }
      }}
    >
      <form
        method="dialog"
        className="sl-panel sl-sheet__panel flex max-h-[92dvh] flex-col sm:max-h-[86dvh]"
      >
        <h2
          id={titleId}
          className="font-display text-ink mb-3 flex-none text-[1.625rem] leading-tight"
        >
          How to play
        </h2>
        <div
          role="region"
          aria-labelledby={titleId}
          tabIndex={0}
          className="focus-visible:outline-focus border-line -mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-sm border-y px-2 py-4"
        >
          <GuideContent room={room} heading="h3" />
        </div>
        <button
          type="submit"
          className="sl-btn sl-btn--ghost mt-4 w-full flex-none"
        >
          Close
        </button>
      </form>
    </dialog>
  );
}
