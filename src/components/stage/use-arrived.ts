import { useCallback, useState, useSyncExternalStore } from "react";
import { noSnapshot, noSubscription } from "@/client/no-subscription";
import type { StagePhase } from "@/components/three/engine";
import { sceneDown, useStage } from "./stage-context";

const MAX_WAIT_MS = 2200;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function useArrived(phase: StagePhase): boolean {
  const stage = useStage();
  const [moving] = useState(
    () =>
      stage.phase !== null && stage.phase !== phase && !prefersReducedMotion(),
  );
  const [waited, setWaited] = useState(false);
  const waitForCamera = useCallback(() => {
    const timer = window.setTimeout(() => setWaited(true), MAX_WAIT_MS);

    return () => window.clearTimeout(timer);
  }, []);

  useSyncExternalStore(
    moving ? waitForCamera : noSubscription,
    noSnapshot,
    noSnapshot,
  );
  const settled = stage.phase === phase || sceneDown(stage.status);

  return !moving || settled || waited;
}
