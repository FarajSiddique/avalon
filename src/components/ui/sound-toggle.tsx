import {
  useCallback,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { cssVars } from "@/client/css-vars";
import { useSoundToggle, VOLUME_STEP } from "@/client/sound";
import { IconSound, IconSoundLow, IconSoundOff } from "./icons";

const QUIET_BELOW = 40;

function focusControl(event: MouseEvent<HTMLElement>) {
  event.currentTarget.focus({ preventScroll: true });
}

export function SoundToggle() {
  const { enabled, volume, setVolume, toggle } = useSoundToggle();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const statusId = `${panelId}-status`;
  const trigger = useRef<HTMLButtonElement>(null);
  const mute = useRef<HTMLButtonElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const heard = enabled && volume > 0;
  const level = `${volume}%`;
  const Icon = !heard
    ? IconSoundOff
    : volume < QUIET_BELOW
      ? IconSoundLow
      : IconSound;

  const closeWhileOpen = useCallback((node: HTMLDivElement) => {
    const onPress = (event: PointerEvent) => {
      if (!event.composedPath().includes(node)) {
        setOpen(false);
      }
    };

    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      trigger.current?.focus({ preventScroll: true });
      setOpen(false);
    };

    document.addEventListener("pointerdown", onPress, true);
    document.addEventListener("keydown", onEscape, true);

    return () => {
      document.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("keydown", onEscape, true);
    };
  }, []);

  const handleKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) {
      return;
    }

    if (event.key === "Tab") {
      const controls = [trigger.current, mute.current, slider.current];
      const index = (controls as ReadonlyArray<EventTarget | null>).indexOf(
        event.target,
      );
      const next = controls[index + (event.shiftKey ? -1 : 1)];

      if (next) {
        event.preventDefault();
        event.stopPropagation();
        next.focus();
      } else {
        const sound = event.currentTarget;

        requestAnimationFrame(() => {
          if (!sound.contains(sound.ownerDocument.activeElement)) {
            setOpen(false);
          }
        });
      }
    }
  };

  const closeOnFocusOut = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;

    if (next && !event.currentTarget.contains(next)) {
      setOpen(false);
    }
  };

  return (
    <div
      ref={open ? closeWhileOpen : null}
      className="sl-sound"
      onKeyDown={handleKey}
      onBlur={closeOnFocusOut}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-describedby={statusId}
        data-on={heard || undefined}
        onClick={(event) => {
          focusControl(event);
          setOpen((wasOpen) => !wasOpen);
        }}
        className="sl-soundtoggle"
      >
        <span className="sl-soundtoggle__pill">
          <Icon size={17} />
          <span>Sound</span>
          <span
            id={statusId}
            className="sl-soundtoggle__state"
            aria-hidden="true"
          >
            {heard ? level : "Off"}
          </span>
        </span>
      </button>
      <div
        id={panelId}
        role="group"
        aria-label="Sound settings"
        data-open={open || undefined}
        inert={!open}
        className="sl-sound__panel"
      >
        <div className="sl-sound__head">
          <span>Volume</span>
          <span
            data-on={heard || undefined}
            className="sl-sound__level"
            aria-hidden="true"
          >
            {heard ? level : "Muted"}
          </span>
        </div>
        <div className="sl-sound__row">
          <button
            ref={mute}
            type="button"
            role="switch"
            aria-checked={heard}
            aria-label="Sound"
            data-on={heard || undefined}
            onClick={(event) => {
              focusControl(event);
              toggle();
            }}
            className="sl-sound__mute"
          >
            <Icon size={20} />
          </button>
          <input
            ref={slider}
            type="range"
            min={0}
            max={100}
            step={VOLUME_STEP}
            value={volume}
            aria-label="Volume"
            aria-valuetext={heard ? level : `${level}, muted`}
            data-on={heard || undefined}
            onChange={(event) => setVolume(Number(event.currentTarget.value))}
            onClick={focusControl}
            className="sl-sound__range"
            style={cssVars({ "--fill": level })}
          />
        </div>
      </div>
    </div>
  );
}
