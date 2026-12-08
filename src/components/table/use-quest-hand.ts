import { useCallback, useState, useSyncExternalStore } from "react";
import { noSnapshot, noSubscription } from "@/client/no-subscription";
import type { RoomClient } from "@/client/room-client";
import { play } from "@/client/sound";
import type { GameView, QuestCard } from "@/shared/views";

/** Your quest cards on this phone: closed, open, or played. */
export interface QuestHand {
  /** On the team and not played yet: the hand can open. */
  toPlay: boolean;
  open: boolean;
  /** Your card is in (or on its way): only "played and locked" shows. */
  played: boolean;
  /** Played on this page just now: the cards fly up to the fire. */
  fresh: boolean;
  show: () => void;
  playCard: (card: QuestCard) => void;
}

/**
 * The quest hand. It stays closed until "Show my cards", and closes again
 * when the tab is hidden or a card is played. A played card shows at once
 * and sends `play_card`; if the room never gets it (offline, refused) the
 * hand comes back closed. Which card was played is never kept: the room's
 * `yourCard` is not read, and this hook holds only that a card went.
 */
export function useQuestHand(view: GameView, client: RoomClient): QuestHand {
  const { phase } = view;
  // One quest phase: a quest index and the vote that approved its team.
  const round = `${view.questIndex}:${view.proposals.length}`;
  const [opened, setOpened] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);

  const onTeam = phase.name === "quest" && phase.onTeam;
  const played =
    onTeam && (phase.playedIds.includes(view.you.id) || sent === round);
  const toPlay = onTeam && !played;
  const open = toPlay && opened === round;

  // While open: hiding the tab (another app, the call) closes the hand.
  const closeOnHide = useCallback(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") {
        setOpened(null);
      }
    };

    document.addEventListener("visibilitychange", hide);

    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

  useSyncExternalStore(
    open ? closeOnHide : noSubscription,
    noSnapshot,
    noSnapshot,
  );

  return {
    toPlay,
    open,
    played,
    fresh: played && fresh === round,
    show: () => {
      play("deal");
      setOpened(round);
    },
    playCard: (card) => {
      // One sound for both cards: a neighbour can hear the phone.
      play("card-play");
      setOpened(null);
      setSent(round);
      setFresh(round);
      void client.act({ type: "play_card", card }).then((ok) => {
        if (!ok) {
          setSent((current) => (current === round ? null : current));
          setFresh(null);
        }
      });
    },
  };
}
