import { useState } from "react";
import type { ActOutcome, RoomClient } from "@/client/room-client";
import type { GameView, PlayerId } from "@/shared/views";
import type { LadyPhase } from "./lady-words";

export interface LadyPick {
  holder: LadyPhase | null;
  pickId: PlayerId | null;
  sent: boolean;
  problem: Exclude<ActOutcome, "ok"> | null;
  pick: (id: PlayerId) => void;
  confirm: () => void;
}

export function useLadyPick(
  view: GameView,
  phase: LadyPhase | null,
  client: RoomClient,
): LadyPick {
  const [pickId, setPickId] = useState<PlayerId | null>(null);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<LadyPick["problem"]>(null);
  const holder = phase?.holderId === view.you.id ? phase : null;

  const pick = (id: PlayerId) => {
    if (!holder?.eligibleIds.includes(id) || sent) {
      return;
    }

    setProblem(null);
    setPickId(id);
  };

  const confirm = () => {
    if (!holder || !pickId) {
      return;
    }

    setSent(true);
    setProblem(null);
    void client
      .attempt({ type: "lady_examine", targetId: pickId })
      .then((outcome) => {
        if (outcome === "ok") {
          return;
        }

        setSent(false);
        setProblem(outcome);

        if (outcome === "refused") {
          setPickId(null);
        }
      });
  };

  return {
    holder,
    pickId: holder ? pickId : null,
    sent,
    problem,
    pick,
    confirm,
  };
}
