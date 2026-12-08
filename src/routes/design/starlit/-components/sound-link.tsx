import { ProtoLink as Link } from "@/design/proto-link";
import type { ComponentProps } from "react";
import { play, type CueName } from "@/client/sound";

export function SoundLink({
  cue,
  onClick,
  ...props
}: ComponentProps<typeof Link> & { cue: CueName }) {
  return (
    <Link
      {...props}
      onClick={(event) => {
        play(cue);
        onClick?.(event);
      }}
    />
  );
}
