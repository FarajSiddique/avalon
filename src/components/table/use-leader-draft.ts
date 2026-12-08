import { useState } from "react";
import type { RoomClient } from "@/client/room-client";
import { play } from "@/client/sound";
import type { GameView, PlayerId } from "@/shared/views";

export interface LeaderDraft {
  ids: ReadonlyArray<PlayerId>;
  toggle: ((id: PlayerId) => void) | null;
  complete: boolean;
}

export function useLeaderDraft(
  view: GameView,
  client: RoomClient,
): LeaderDraft {
  const { phase } = view;
  const round = `${view.questIndex}:${view.proposals.length}`;
  const [local, setLocal] = useState<{
    round: string;
    ids: ReadonlyArray<PlayerId>;
  } | null>(null);

  if (phase.name !== "team_building") {
    return { ids: [], toggle: null, complete: false };
  }

  const youLead = view.leaderId === view.you.id;
  const ids = youLead && local?.round === round ? local.ids : phase.draftIds;
  const size = phase.teamSize;

  const toggle = (id: PlayerId) => {
    let next: ReadonlyArray<PlayerId>;

    if (ids.includes(id)) {
      play("unpick");
      next = ids.filter((x) => x !== id);
    } else if (ids.length < size) {
      play("pick", { index: ids.length });

      if (ids.length + 1 === size) {
        play("team-complete", { delay: 0.2 });
      }

      next = [...ids, id];
    } else {
      return;
    }

    const mine = { round, ids: next };

    setLocal(mine);
    void client.act({ type: "draft_team", playerIds: [...next] }).then((ok) => {
      if (!ok) {
        setLocal((current) => (current === mine ? null : current));
      }
    });
  };

  return {
    ids,
    toggle: youLead ? toggle : null,
    complete: ids.length === size,
  };
}
