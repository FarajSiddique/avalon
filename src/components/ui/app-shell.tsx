import { ClientOnly } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { NightSky } from "@/components/art/night-sky";
import { Stage } from "@/components/stage/stage";
import {
  StageProvider,
  type IsNextInFlow,
} from "@/components/stage/stage-context";
import { StageRecovery } from "@/components/stage/stage-recovery";
import { StatsOverlay } from "@/components/stage/stats-overlay";
import { SoundToggle } from "@/components/ui/sound-toggle";

export function AppShell({
  children,
  bar,
  isNextInFlow,
}: {
  children: ReactNode;
  bar?: ReactNode;
  isNextInFlow?: IsNextInFlow;
}) {
  return (
    <div
      data-app-shell=""
      className="bg-canvas font-body text-ink relative isolate flex min-h-dvh flex-1 flex-col"
    >
      {bar}
      <ClientOnly fallback={null}>
        <NightSky />
      </ClientOnly>
      <StageProvider isNextInFlow={isNextInFlow}>
        <Stage />
        {children}
        <StageRecovery />
      </StageProvider>
      <SoundToggle />
      <StatsOverlay />
    </div>
  );
}
