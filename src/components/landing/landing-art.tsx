import { useRef } from "react";
import { useStage, useStageSlot } from "@/components/stage/stage-context";

const FADE = 0.16;

export function LandingArt({ className }: { className?: string }) {
  const { status } = useStage();
  const place = useRef<HTMLDivElement>(null);
  const onStage = status !== "failed";

  useStageSlot(
    onStage ? { mode: "hero", reveal: "focus", fade: FADE } : null,
    place,
  );

  return (
    <div
      ref={place}
      className={className}
      data-stage-slot={onStage ? "hero" : undefined}
    />
  );
}
