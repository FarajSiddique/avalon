import { useState } from "react";
import type { GameView, TurnTimeout } from "@/shared/views";

export type FinalLead = Extract<TurnTimeout, { kind: "lead" }>;

export function finalLeadIn(view: GameView, known: number): FinalLead | null {
  const last = view.timeouts.at(-1);

  return view.timeouts.length > known &&
    view.phase.name === "game_over" &&
    view.phase.reason === "five_rejections" &&
    last?.kind === "lead"
    ? last
    : null;
}

export function useFinalLead(view: GameView): FinalLead | null {
  const [known, setKnown] = useState(view.timeouts.length);
  const [lead, setLead] = useState<FinalLead | null>(null);

  if (view.timeouts.length !== known) {
    setKnown(view.timeouts.length);
    setLead(finalLeadIn(view, known));
  }

  return view.phase.name === "game_over" ? lead : null;
}
