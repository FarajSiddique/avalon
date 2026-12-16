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

function reveal(
  track: HTMLElement,
  item: HTMLElement,
  behavior: ScrollBehavior,
) {
  const pad =
    Number.parseFloat(getComputedStyle(track).scrollPaddingInline) || 0;
  const start = item.offsetLeft - pad;
  const end = item.offsetLeft + item.offsetWidth + pad - track.clientWidth;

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

    el?.scrollBy({ left: direction * el.clientWidth * 0.75, behavior: calm() });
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
