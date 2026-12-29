import { useCallback, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useHoldToReveal } from "@/client/use-hold-to-reveal";
import type { GameView } from "@/shared/views";
import { IconHold } from "@/components/ui/icons";
import { RoleFace } from "./role-face";
import { closeClouds, openClouds, useCardStars } from "./sky-card";

interface Anchor {
  top: number;
  bottom: number;
  left: number;
  align: "items-start" | "items-center" | "items-end";
}

const GAP = 8;
const GUTTER = 16;
const ROOMY = 320;

function anchorBeside(node: HTMLElement | null): Anchor | null {
  if (!node) {
    return null;
  }

  const rect = node.getBoundingClientRect();

  const left = Math.max(GUTTER, rect.left);
  const under = window.innerHeight - rect.bottom;
  const beside = window.innerWidth - rect.right - GAP - GUTTER;

  if (Math.max(rect.top, under) < ROOMY && beside >= ROOMY) {
    return {
      top: GAP,
      bottom: GAP,
      left: rect.right + GAP,
      align: "items-center",
    };
  }

  return rect.top > under
    ? {
        top: GAP,
        bottom: under + rect.height + GAP,
        left,
        align: "items-end",
      }
    : { top: rect.bottom + GAP, bottom: GUTTER, left, align: "items-start" };
}

export function RolePeek({ view }: { view: GameView }) {
  const buttonNode = useRef<HTMLButtonElement | null>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const hold = useHoldToReveal({
    onReveal: () => {
      setAnchor(anchorBeside(buttonNode.current));
      openClouds();
    },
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

      buttonNode.current = node;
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
      {revealed && host && anchor
        ? createPortal(
            <div
              className={`pointer-events-none fixed z-50 flex justify-start [container:role-card/size] ${anchor.align}`}
              style={{
                top: anchor.top,
                left: anchor.left,
                right: GUTTER,
                bottom: anchor.bottom,
              }}
              data-role-peek-card=""
            >
              <div
                id={id}
                className="sl-panel sl-rise border-accent-strong bg-well card-tiny:px-3 card-tiny:py-2 flex max-h-full w-full max-w-[22rem] flex-col items-center overflow-hidden px-4 py-3 text-center"
                style={{ boxShadow: "var(--glow-star)" }}
              >
                <RoleFace view={view} compact />
                <span className="text-ink-muted mt-2 block text-base leading-snug">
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
