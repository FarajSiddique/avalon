import { useSoundToggle } from "@/client/sound";
import { IconSound, IconSoundOff } from "./icons";

export function SoundToggle() {
  const { enabled, toggle } = useSoundToggle();
  const Icon = enabled ? IconSound : IconSoundOff;

  return (
    <button
      type="button"
      aria-pressed={enabled}
      onClick={toggle}
      className="sl-soundtoggle"
    >
      <span className="sl-soundtoggle__pill">
        <Icon size={17} />
        <span>Sound</span>
        <span className="sl-soundtoggle__state" aria-hidden="true">
          {enabled ? "On" : "Off"}
        </span>
      </span>
    </button>
  );
}
