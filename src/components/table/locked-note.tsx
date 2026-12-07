import type { ReactNode } from "react";
import { cssVars } from "@/client/css-vars";
import { IconLock } from "@/components/ui/icons";
import { ms } from "./timelines";

/** "Your vote is locked" and "Your card is played": the lock closes as it rises. */
export function LockedNote({
  children,
  at = 0,
}: {
  children: ReactNode;
  at?: number;
}) {
  return (
    <p
      role="status"
      aria-live="polite"
      className="bg-well border-line sl-rise sl-lock sl-seq flex items-center justify-center gap-2 rounded-md border px-4 py-3 text-[1.0625rem] font-bold"
      style={cssVars({ "--at": ms(at) })}
      data-locked=""
    >
      <IconLock size={20} className="text-accent" />
      {children}
    </p>
  );
}
