import { useCallback, useRef } from "react";
import { lookSummary } from "@/client/avatar";
import type { Avatar } from "@/shared/avatar";
import { IconCheck } from "@/components/ui/icons";
import { AvatarMaker } from "./avatar-maker";
import "./look-picker.css";

const FOCUSABLE = "button:not([disabled]), [href], [tabindex='0']";

function keepFocusInside(sheet: HTMLElement, event: KeyboardEvent) {
  const items = [...sheet.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const first = items.at(0);
  const last = items.at(-1);

  if (!first || !last) {
    return;
  }

  const active = document.activeElement;
  const inside = active !== sheet && sheet.contains(active);

  if (!inside) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  } else if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

export function LookPicker({
  value,
  onChange,
  onClose,
}: {
  value: Avatar;
  onChange: (next: Avatar) => void;
  onClose: () => void;
}) {
  const sheet = useRef<HTMLElement | null>(null);

  const place = useCallback((el: HTMLElement | null) => {
    sheet.current = el;
    el?.focus({ preventScroll: true });
  }, []);

  const listen = useCallback(
    (el: HTMLButtonElement | null) => {
      if (!el) {
        return;
      }

      const onKey = (event: KeyboardEvent) => {
        if (event.defaultPrevented) {
          return;
        }

        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        } else if (event.key === "Tab" && sheet.current) {
          keepFocusInside(sheet.current, event);
        }
      };

      document.addEventListener("keydown", onKey);

      return () => document.removeEventListener("keydown", onKey);
    },
    [onClose],
  );

  return (
    <>
      <button
        ref={listen}
        type="button"
        aria-label="Close your look"
        tabIndex={-1}
        className="fixed inset-0 z-20 cursor-default"
        onClick={onClose}
      />
      <section
        ref={place}
        role="dialog"
        aria-modal="true"
        aria-label="Your look"
        aria-describedby="look-picker-note"
        tabIndex={-1}
        data-picker=""
        className="sl-panel sl-rise sl-look-sheet outline-none"
      >
        <header className="sl-look-sheet__head">
          <h2 className="font-display text-2xl leading-tight font-medium">
            Your look
          </h2>
          <p
            id="look-picker-note"
            className="text-ink-muted hidden text-sm lg:block"
          >
            How you appear at the table. It says nothing about your role.
          </p>
          <p className="sl-look-sheet__summary lg:sr-only" aria-live="polite">
            {lookSummary(value)}
          </p>
        </header>
        <div className="sl-look-sheet__body">
          <AvatarMaker value={value} onChange={onChange} />
        </div>
        <footer className="sl-look-sheet__foot">
          <button
            type="button"
            className="sl-btn sl-btn--primary w-full lg:w-auto lg:px-8"
            onClick={onClose}
          >
            <IconCheck size={18} />
            Done
          </button>
        </footer>
      </section>
    </>
  );
}
