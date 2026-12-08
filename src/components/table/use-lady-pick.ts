import { useState } from "react";
import type { RoomClient } from "@/client/room-client";
import type { GameView, PlayerId } from "@/shared/views";
import type { LadyPhase } from "./lady-words";

export interface LadyPick {
  holder: LadyPhase | null;
  pickId: PlayerId | null;
  sent: boolean;
  refused: boolean;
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
  const [refused, setRefused] = useState(false);
  const holder = phase?.holderId === view.you.id ? phase : null;

  const pick = (id: PlayerId) => {
    if (!holder?.eligibleIds.includes(id) || sent) {
      return;
    }

    setRefused(false);
    setPickId(id);
  };

  const confirm = () => {
    if (!holder || !pickId) {
      return;
    }

    setSent(true);
    void client.act({ type: "lady_examine", targetId: pickId }).then((ok) => {
      if (!ok) {
        setSent(false);
        setPickId(null);
        setRefused(true);
      }
    });
  };

  return {
    holder,
    pickId: holder ? pickId : null,
    sent,
    refused,
    pick,
    confirm,
  };
}
