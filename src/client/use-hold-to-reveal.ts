import { useCallback, useRef, useState } from "react";

export interface HoldToReveal {
  revealed: boolean;
  holdProps: {
    ref: (node: HTMLElement | null) => (() => void) | undefined;
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
    onPointerUp: () => void;
    onPointerCancel: () => void;
    onPointerLeave: () => void;
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
    onKeyUp: (event: React.KeyboardEvent<HTMLElement>) => void;
    onBlur: () => void;
    onContextMenu: (event: React.MouseEvent<HTMLElement>) => void;
    "aria-pressed": boolean;
    style: React.CSSProperties;
  };
}

const HOLD_KEYS = new Set([" ", "Enter"]);

export interface HoldToRevealOptions {
  onReveal?: () => void;
  onHide?: () => void;
}

export function useHoldToReveal({
  onReveal,
  onHide,
}: HoldToRevealOptions = {}): HoldToReveal {
  const [revealed, setRevealed] = useState(false);
  const shown = useRef(false);
  const hide = useCallback(() => {
    if (!shown.current) {
      return;
    }

    shown.current = false;
    onHide?.();
    setRevealed(false);
  }, [onHide]);

  const reveal = () => {
    if (shown.current) {
      return;
    }

    shown.current = true;
    onReveal?.();
    setRevealed(true);
  };

  const ref = useCallback(
    (node: HTMLElement | null) => {
      if (!node) {
        return;
      }

      const onVisibility = () => {
        if (document.hidden) {
          hide();
        }
      };

      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("blur", hide);

      return () => {
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("blur", hide);
      };
    },
    [hide],
  );

  return {
    revealed,
    holdProps: {
      ref,
      onPointerDown: (event) => {
        if (event.pointerType === "mouse" && event.button !== 0) {
          return;
        }

        event.currentTarget.setPointerCapture(event.pointerId);
        reveal();
      },
      onPointerUp: hide,
      onPointerCancel: hide,
      onPointerLeave: hide,
      onKeyDown: (event) => {
        if (HOLD_KEYS.has(event.key)) {
          event.preventDefault();
          reveal();
        }
      },
      onKeyUp: (event) => {
        if (HOLD_KEYS.has(event.key)) {
          hide();
        }
      },
      onBlur: hide,
      onContextMenu: (event) => event.preventDefault(),
      "aria-pressed": revealed,
      style: {
        touchAction: "none",
        userSelect: "none",
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
      },
    },
  };
}
