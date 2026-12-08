import { useCallback, useRef, useState } from "react";

const HOLD_KEYS = new Set([" ", "Enter"]);
const TICK_MS = 100;

export interface HoldConfirm {
  holding: boolean;
  progress: number;
  holdProps: {
    ref: (node: HTMLElement | null) => (() => void) | undefined;
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => void;
    onPointerUp: () => void;
    onPointerCancel: () => void;
    onLostPointerCapture: () => void;
    onPointerLeave: () => void;
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
    onKeyUp: (event: React.KeyboardEvent<HTMLElement>) => void;
    onBlur: () => void;
    onContextMenu: (event: React.MouseEvent<HTMLElement>) => void;
    style: React.CSSProperties;
  };
}

export function useHoldConfirm({
  duration = 1000,
  disabled = false,
  onConfirm,
}: {
  duration?: number;
  disabled?: boolean;
  onConfirm: () => void;
}): HoldConfirm {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const timers = useRef<{ done: number; tick: number } | null>(null);

  const stop = useCallback(() => {
    if (!timers.current) {
      return;
    }

    window.clearTimeout(timers.current.done);
    window.clearInterval(timers.current.tick);
    timers.current = null;
    setHolding(false);
    setProgress(0);
  }, []);

  const start = () => {
    if (disabled || timers.current) {
      return;
    }

    const began = performance.now();

    setHolding(true);
    timers.current = {
      done: window.setTimeout(() => {
        stop();
        onConfirm();
      }, duration),
      tick: window.setInterval(() => {
        setProgress(Math.min(1, (performance.now() - began) / duration));
      }, TICK_MS),
    };
  };

  const ref = useCallback(
    (node: HTMLElement | null) => {
      if (!node) {
        return;
      }

      const onVisibility = () => {
        if (document.hidden) {
          stop();
        }
      };

      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("blur", stop);

      return () => {
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("blur", stop);
        stop();
      };
    },
    [stop],
  );

  return {
    holding,
    progress,
    holdProps: {
      ref,
      onPointerDown: (event) => {
        if (event.pointerType === "mouse" && event.button !== 0) {
          return;
        }

        event.currentTarget.setPointerCapture(event.pointerId);
        start();
      },
      onPointerMove: (event) => {
        const box = event.currentTarget.getBoundingClientRect();
        const off =
          event.clientX < box.left ||
          event.clientX > box.right ||
          event.clientY < box.top ||
          event.clientY > box.bottom;

        if (off) {
          stop();
        }
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      onLostPointerCapture: stop,
      onPointerLeave: stop,
      onKeyDown: (event) => {
        if (HOLD_KEYS.has(event.key)) {
          event.preventDefault();

          if (!event.repeat) {
            start();
          }
        }
      },
      onKeyUp: (event) => {
        if (HOLD_KEYS.has(event.key)) {
          stop();
        }
      },
      onBlur: stop,
      onContextMenu: (event) => event.preventDefault(),
      style: {
        touchAction: "none",
        userSelect: "none",
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
      },
    },
  };
}
