import { useState } from "react";
import type { RoomClient } from "@/client/room-client";
import { play } from "@/client/sound";
import type { GameView, PlayerId } from "@/shared/views";

/** The team the table shows while the leader picks, and how to change it. */
export interface LeaderDraft {
  ids: ReadonlyArray<PlayerId>;
  /** Set when you lead: add or take off one player. */
  toggle: ((id: PlayerId) => void) | null;
  complete: boolean;
}

/**
 * The leader's picks. On the leader's phone a tap shows at once and sends
 * the whole draft (`draft_team`), so picks never wait on the room; every
 * other phone shows the room's `draftIds`, live. A new round (a new quest
 * or a new vote) starts again from the room's draft, as does a reload. A
 * pick the room never got (offline, refused) falls back to its draft.
 *
 * Each pick is a note higher than the last, and completing the team
 * resolves into a chord.
 */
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
    // Not sent (offline) or refused: show the room's draft again, unless
    // a newer pick has replaced this one meanwhile.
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
