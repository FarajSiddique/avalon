import { useCallback, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { EndOutcome } from "@/client/early-end";
import { IconCross, IconDoor } from "@/components/ui/icons";
import { focusAfterEndGame } from "./end-game-focus";

type Step = "asking" | "sending" | "failed";

export function EndGameSheet({
  onEnd,
  onClose,
}: {
  onEnd: () => Promise<EndOutcome>;
  onClose: () => void;
}) {
  const titleId = useId();
  const bodyId = useId();
  const end = useRef<HTMLButtonElement>(null);
  const [step, setStep] = useState<Step>("asking");
  const sending = step === "sending";

  const show = useCallback((dialog: HTMLDialogElement | null) => {
    if (!dialog) {
      return;
    }

    if (!dialog.open) {
      dialog.showModal();
    }

    return () => {
      dialog.close();
      queueMicrotask(focusAfterEndGame);
    };
  }, []);

  const keepPlaying = () => {
    if (!sending) {
      onClose();
    }
  };

  const endGame = () => {
    setStep("sending");
    void onEnd().then((outcome) => {
      if (outcome === "already_over") {
        onClose();
      } else if (outcome === "failed") {
        flushSync(() => setStep("failed"));
        end.current?.focus();
      }
    });
  };

  return (
    <dialog
      ref={show}
      className="sl-sheet"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      data-testid="end-game-sheet"
      onCancel={(event) => {
        event.preventDefault();
        keepPlaying();
      }}
      onClose={(event) => {
        const dialog = event.currentTarget;

        if (dialog.open || !dialog.isConnected) {
          return;
        }

        if (sending) {
          dialog.showModal();
        } else {
          onClose();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          keepPlaying();
        }
      }}
    >
      <div className="sl-panel sl-sheet__panel">
        <h2
          id={titleId}
          className="font-display text-ink mb-2 text-[1.625rem] leading-tight"
        >
          End this game?
        </h2>
        <p id={bodyId} className="text-ink-muted text-base leading-snug">
          Everyone goes back to the lobby and nobody wins. You keep the same
          room, seats and settings. Roles stay secret.
        </p>
        {step === "failed" ? (
          <p
            role="alert"
            className="text-fail mt-4 flex items-start gap-2 text-base leading-snug"
          >
            <IconCross size={18} className="mt-0.5" />
            Couldn&apos;t end the game. Check your connection and try again.
          </p>
        ) : null}
        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            className="sl-btn sl-btn--primary flex-1"
            disabled={sending}
            onClick={keepPlaying}
          >
            Keep playing
          </button>
          <button
            ref={end}
            type="button"
            className="sl-btn sl-btn--ghost flex-1"
            disabled={sending}
            onClick={endGame}
          >
            <IconDoor size={18} />
            {sending ? "Ending…" : "End game"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
