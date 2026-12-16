import {
  useCallback,
  useId,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { cssVars } from "@/client/css-vars";
import { useSoundToggle, VOLUME_STEP } from "@/client/sound";
import { IconSound, IconSoundLow, IconSoundOff } from "./icons";

const QUIET_BELOW = 40;

export function SoundToggle() {
  const { enabled, volume, setVolume, toggle } = useSoundToggle();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const heard = enabled && volume > 0;
  const level = `${volume}%`;
  const Icon = !heard
    ? IconSoundOff
    : volume < QUIET_BELOW
      ? IconSoundLow
      : IconSound;

  const closeOnOutsidePress = useCallback((node: HTMLDivElement) => {
    const onPress = (event: PointerEvent) => {
      if (!event.composedPath().includes(node)) {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", onPress, true);

    return () => document.removeEventListener("pointerdown", onPress, true);
  }, []);

  const closeOnEscape = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || !open) {
      return;
    }

    event.stopPropagation();
    setOpen(false);
    event.currentTarget.querySelector<HTMLButtonElement>("button")?.focus();
  };

  const closeOnFocusOut = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;

    if (next && !event.currentTarget.contains(next)) {
      setOpen(false);
    }
  };

  return (
    <div
      ref={open ? closeOnOutsidePress : null}
      className="sl-sound"
      onKeyDown={closeOnEscape}
      onBlur={closeOnFocusOut}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        data-on={heard || undefined}
        onClick={() => setOpen(!open)}
        className="sl-soundtoggle"
      >
        <span className="sl-soundtoggle__pill">
          <Icon size={17} />
          <span>Sound</span>
          <span className="sl-soundtoggle__state" aria-hidden="true">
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
            type="button"
            role="switch"
            aria-checked={heard}
            aria-label="Sound"
            data-on={heard || undefined}
            onClick={toggle}
            className="sl-sound__mute"
          >
            <Icon size={20} />
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={VOLUME_STEP}
            value={volume}
            aria-label="Volume"
            aria-valuetext={heard ? level : `${level}, muted`}
            data-on={heard || undefined}
            onChange={(event) => setVolume(Number(event.currentTarget.value))}
            className="sl-sound__range"
            style={cssVars({ "--fill": level })}
          />
        </div>
      </div>
    </div>
  );
}
