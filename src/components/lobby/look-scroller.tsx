import {
  useCallback,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { LookIcon } from "./look-icon";

const OPTION = "[data-look]";

function calm(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "instant"
    : "smooth";
}

function padOf(track: HTMLElement): number {
  return Number.parseFloat(getComputedStyle(track).scrollPaddingInline) || 0;
}

function span(track: HTMLElement, item: HTMLElement) {
  const pad = padOf(track);

  return {
    start: item.offsetLeft - pad,
    end: item.offsetLeft + item.offsetWidth + pad - track.clientWidth,
  };
}

function shownAt(track: HTMLElement, item: HTMLElement, left: number) {
  const pad = padOf(track);
  const room = track.scrollWidth - track.clientWidth;
  const startPad = left <= 1 ? 0 : pad;
  const endPad = left >= room - 1 ? 0 : pad;

  return (
    item.offsetLeft - startPad >= left - 1 &&
    item.offsetLeft + item.offsetWidth + endPad <= left + track.clientWidth + 1
  );
}

function reveal(
  track: HTMLElement,
  item: HTMLElement,
  behavior: ScrollBehavior,
) {
  const { start, end } = span(track, item);

  if (start < track.scrollLeft) {
    track.scrollTo({ left: start, behavior });
  } else if (end > track.scrollLeft) {
    track.scrollTo({ left: end, behavior });
  }
}

function markOverflow(frame: HTMLElement, track: HTMLElement) {
  const room = track.scrollWidth - track.clientWidth;

  frame.toggleAttribute("data-more-start", track.scrollLeft > 1);
  frame.toggleAttribute("data-more-end", track.scrollLeft < room - 1);
}

function keepFocus(event: MouseEvent) {
  event.preventDefault();
}

function step(event: KeyboardEvent<HTMLDivElement>) {
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>(OPTION)];
  const at = items.findIndex((item) => item.matches(":focus"));
  const to =
    event.key === "ArrowRight"
      ? at + 1
      : event.key === "ArrowLeft"
        ? at - 1
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? items.length - 1
            : -1;
  const target = at === -1 ? undefined : items[to];

  if (target) {
    event.preventDefault();
    target.focus();
  }
}

export function LookScroller({
  chosen,
  name,
  children,
}: {
  chosen: string;
  name: string;
  children: ReactNode;
}) {
  const track = useRef<HTMLDivElement | null>(null);
  const shown = useRef(false);

  const watch = useCallback((el: HTMLDivElement | null) => {
    track.current = el;
    const frame = el?.parentElement;

    if (!el || !frame) {
      return;
    }

    const update = () => markOverflow(frame, el);
    const observer = new ResizeObserver(update);

    observer.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    update();

    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, []);

  const showChosen = useCallback(
    (frame: HTMLDivElement | null) => {
      const el = track.current;
      const item = el?.querySelector<HTMLElement>(`[data-look="${chosen}"]`);

      if (!frame || !el || !item) {
        return;
      }

      reveal(el, item, shown.current ? calm() : "instant");
      shown.current = true;
    },
    [chosen],
  );

  const nudge = (direction: 1 | -1) => {
    const el = track.current;

    if (!el) {
      return;
    }

    const room = el.scrollWidth - el.clientWidth;
    const left = Math.min(
      room,
      Math.max(0, el.scrollLeft + direction * el.clientWidth * 0.75),
    );
    const focused = el.querySelector<HTMLElement>(`${OPTION}:focus`);

    el.scrollTo({ left, behavior: calm() });

    if (focused && !shownAt(el, focused, left)) {
      const visible = [...el.querySelectorAll<HTMLElement>(OPTION)].filter(
        (item) => shownAt(el, item, left),
      );

      (direction === 1 ? visible[0] : visible.at(-1))?.focus({
        preventScroll: true,
      });
    }
  };

  return (
    <div ref={showChosen} className="sl-look-scroll" data-scroller={name}>
      <div ref={watch} className="sl-look-scroll__track" onKeyDown={step}>
        {children}
      </div>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onMouseDown={keepFocus}
        className="sl-look-scroll__nudge sl-look-scroll__nudge--start"
        onClick={() => nudge(-1)}
      >
        <LookIcon name="previous" size={20} />
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onMouseDown={keepFocus}
        className="sl-look-scroll__nudge sl-look-scroll__nudge--end"
        onClick={() => nudge(1)}
      >
        <LookIcon name="next" size={20} />
      </button>
    </div>
  );
}
