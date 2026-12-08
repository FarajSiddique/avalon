import { useSyncExternalStore } from "react";
import { noSubscription } from "./no-subscription";
import { hasWebGL2 } from "./webgl";

export type WebGLGate = "checking" | "ok" | "none";

let answer: "ok" | "none" | null = null;

function snapshot(): WebGLGate {
  answer ??= hasWebGL2() ? "ok" : "none";

  return answer;
}

const serverSnapshot = (): WebGLGate => "checking";

export function useWebGLGate(): WebGLGate {
  return useSyncExternalStore(noSubscription, snapshot, serverSnapshot);
}
