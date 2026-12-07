import { useCallback, useState, useSyncExternalStore } from "react";
import { noSnapshot, noSubscription } from "@/client/no-subscription";
import type { StagePhase } from "@/components/three/engine";
import { useStage } from "./stage-context";

/** The longest the overlays wait for the camera to settle. */
const MAX_WAIT_MS = 2200;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Whether a screen's overlays may show. Arriving from another screen, the
 * camera is still moving to `phase`: wait until it settles, or a little
 * over a move's length if it never says so. A direct load, a failed stage
 * and reduced motion show them at once.
 */
export function useArrived(phase: StagePhase): boolean {
  const stage = useStage();
  const [moving] = useState(
    () =>
      stage.phase !== null && stage.phase !== phase && !prefersReducedMotion(),
  );
  const [waited, setWaited] = useState(false);
  // The fallback timer lives as long as a subscription: set up after the
  // first commit, cleared on unmount (StrictMode clears and sets it again).
  const waitForCamera = useCallback(() => {
    const timer = window.setTimeout(() => setWaited(true), MAX_WAIT_MS);

    return () => window.clearTimeout(timer);
  }, []);

  useSyncExternalStore(
    moving ? waitForCamera : noSubscription,
    noSnapshot,
    noSnapshot,
  );
  const settled = stage.phase === phase || stage.status === "failed";

  return !moving || settled || waited;
}
