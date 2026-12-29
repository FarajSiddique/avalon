import type { MouseEvent, ReactNode, Ref } from "react";
import { cssVars } from "@/client/css-vars";
import { useSoundToggle, VOLUME_STEP } from "@/client/sound";
import { soundLevel } from "./sound-level";

function focusControl(event: MouseEvent<HTMLElement>) {
  event.currentTarget.focus({ preventScroll: true });
}

export function SoundControls({
  mute,
  slider,
  label,
}: {
  mute?: Ref<HTMLButtonElement>;
  slider?: Ref<HTMLInputElement>;
  label?: ReactNode;
}) {
  const sound = useSoundToggle();
  const { heard, level, Icon } = soundLevel(sound);

  return (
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
          sound.toggle();
        }}
        className="sl-sound__mute"
      >
        <Icon size={20} />
      </button>
      {label}
      <input
        ref={slider}
        type="range"
        min={0}
        max={100}
        step={VOLUME_STEP}
        value={sound.volume}
        aria-label="Volume"
        aria-valuetext={heard ? level : `${level}, muted`}
        data-on={heard || undefined}
        onChange={(event) => sound.setVolume(Number(event.currentTarget.value))}
        onClick={focusControl}
        className="sl-sound__range"
        style={cssVars({ "--fill": level })}
      />
    </div>
  );
}
