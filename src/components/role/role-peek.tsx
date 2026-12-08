import { useCallback, useId, useState } from "react";
import { createPortal } from "react-dom";
import { useHoldToReveal } from "@/client/use-hold-to-reveal";
import type { GameView } from "@/shared/views";
import { IconHold } from "@/components/ui/icons";
import { RoleFace } from "./role-face";
import { closeClouds, openClouds, useCardStars } from "./sky-card";

export function RolePeek({ view }: { view: GameView }) {
  const hold = useHoldToReveal({
    onReveal: openClouds,
    onHide: closeClouds,
  });
  const { revealed } = hold;

  useCardStars(revealed);
  const id = useId();
  const [host, setHost] = useState<HTMLElement | null>(null);
  const holdRef = hold.holdProps.ref;
  const button = useCallback(
    (node: HTMLButtonElement | null) => {
      if (!node) {
        return undefined;
      }

      setHost(node.closest<HTMLElement>("[data-app-shell]"));

      return holdRef(node);
    },
    [holdRef],
  );

  return (
    <>
      <button
        type="button"
        {...hold.holdProps}
        ref={button}
        data-role-peek=""
        aria-controls={revealed ? id : undefined}
        aria-label={
          revealed ? undefined : "Your role. Press and hold to see it."
        }
        className="sl-btn sl-btn--ghost min-h-11 shrink-0 gap-1.5 px-3"
      >
        <IconHold size={18} className="text-accent" />
        Your role
      </button>
      {revealed && host
        ? createPortal(
            <div
              className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4"
              data-role-peek-card=""
            >
              <div
                id={id}
                className="sl-panel sl-rise border-accent-strong bg-well flex max-h-full w-full max-w-[22rem] flex-col items-center overflow-hidden px-4 pt-3.5 pb-4 text-center"
                style={{ boxShadow: "var(--glow-star)" }}
              >
                <RoleFace view={view} compact />
                <span className="text-ink-muted mt-3 block text-base leading-snug">
                  Let go to hide it again.
                </span>
              </div>
            </div>,
            host,
          )
        : null}
    </>
  );
}
