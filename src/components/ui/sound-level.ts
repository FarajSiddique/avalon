import type { SoundToggle } from "@/client/sound/use-sound";
import { IconSound, IconSoundLow, IconSoundOff } from "./icons";

const QUIET_BELOW = 40;

export function soundLevel({
  enabled,
  volume,
}: Pick<SoundToggle, "enabled" | "volume">) {
  const heard = enabled && volume > 0;
  const audible = volume < QUIET_BELOW ? IconSoundLow : IconSound;

  return {
    heard,
    level: `${volume}%`,
    Icon: heard ? audible : IconSoundOff,
  };
}
