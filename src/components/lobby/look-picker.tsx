import { useCallback, useRef, useState } from "react";
import { lookSummary } from "@/client/avatar";
import { useWide } from "@/client/use-wide";
import type { Avatar } from "@/shared/avatar";
import { IconCheck } from "@/components/ui/icons";
import { AvatarMaker, type PickLook } from "./avatar-maker";
import { LookIcon } from "./look-icon";
import { withChange, type LookChange, type LookPart } from "./look-parts";
import "./look-picker.css";

const FOCUSABLE =
  "button:not([disabled]):not([tabindex='-1']), [href], [tabindex='0']";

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
  const wide = useWide();
  const [part, setPart] = useState<LookPart>("skin");
  const [changes, setChanges] = useState<ReadonlyArray<LookChange>>([]);
  const last = changes.at(-1);

  const pick: PickLook = (key, item) => {
    if (value[key] === item) {
      return;
    }

    setChanges([...changes, { part: key, before: value }]);
    onChange(withChange(value, key, item));
  };

  const undo = () => {
    if (!last) {
      return;
    }

    setChanges(changes.slice(0, -1));
    setPart(last.part);
    onChange(last.before);
  };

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
          <h2 className="font-display min-w-0 flex-1 text-2xl leading-tight font-medium">
            Your look
          </h2>
          <p id="look-picker-note" className="sr-only">
            How you appear at the table. It says nothing about your role.
          </p>
          <p className="sr-only" aria-live="polite">
            {lookSummary(value)}
          </p>
          <button
            type="button"
            aria-disabled={!last}
            className="sl-look-undo"
            onClick={undo}
          >
            <LookIcon name="undo" size={18} />
            <span className="sl-look-undo__text">Undo</span>
          </button>
          <button
            type="button"
            className="sl-btn sl-btn--primary sl-look-done"
            onClick={onClose}
          >
            <IconCheck size={18} />
            Done
          </button>
        </header>
        <div className="sl-look-sheet__body">
          <AvatarMaker
            value={value}
            onPick={pick}
            part={part}
            onPart={setPart}
            wide={wide}
          />
        </div>
      </section>
    </>
  );
}
