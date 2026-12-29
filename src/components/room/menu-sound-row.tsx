import { useSoundToggle } from "@/client/sound";
import { SoundControls } from "@/components/ui/sound-controls";
import { soundLevel } from "@/components/ui/sound-level";

export function MenuSoundRow() {
  const { heard, level } = soundLevel(useSoundToggle());

  return (
    <div className="sl-menu__row" role="group" aria-label="Sound settings">
      <div className="min-w-0 flex-1">
        <SoundControls label={<span className="font-bold">Sound</span>} />
      </div>
      <span
        className="sl-sound__level w-10 text-right text-sm font-extrabold"
        data-on={heard || undefined}
        aria-hidden="true"
      >
        {heard ? level : "Off"}
      </span>
    </div>
  );
}
