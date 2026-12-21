import { useCallback, useId, useState } from "react";
import { IconCheck, IconCross } from "@/components/ui/icons";
import type { ScreenId } from "@/shared/views";

export function ScreenRequestSheet({
  screenId,
  more,
  onAnswer,
}: {
  screenId: ScreenId;
  more: number;
  onAnswer: (allow: boolean) => Promise<boolean>;
}) {
  const titleId = useId();
  const [sent, setSent] = useState(false);

  const show = useCallback((dialog: HTMLDialogElement | null) => {
    if (!dialog) {
      return;
    }

    if (!dialog.open) {
      dialog.showModal();
    }

    return () => dialog.close();
  }, []);

  const answer = (allow: boolean) => {
    setSent(true);
    void onAnswer(allow).then((ok) => {
      if (!ok) {
        setSent(false);
      }
    });
  };

  return (
    <dialog
      ref={show}
      className="sl-sheet"
      aria-labelledby={titleId}
      data-testid="screen-request"
      onCancel={(event) => event.preventDefault()}
    >
      <div className="sl-panel sl-sheet__panel">
        <p className="sl-eyebrow">A big screen is asking</p>
        <h2
          id={titleId}
          className="font-display text-ink mt-1 mb-2 text-[1.625rem] leading-tight"
        >
          Big screen {screenId} wants to show this table.
        </h2>
        <p className="text-ink-muted text-base leading-snug">
          Allow it only if it is a laptop or TV at your table.
          {more > 0 ? ` ${more} more waiting.` : ""}
        </p>
        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            className="sl-btn sl-btn--primary flex-1"
            disabled={sent}
            onClick={() => answer(true)}
          >
            <IconCheck size={18} />
            Allow
          </button>
          <button
            type="button"
            className="sl-btn sl-btn--ghost flex-1"
            disabled={sent}
            onClick={() => answer(false)}
          >
            <IconCross size={18} />
            Refuse
          </button>
        </div>
      </div>
    </dialog>
  );
}
