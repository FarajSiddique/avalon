import { useCallback, useState, useSyncExternalStore } from "react";
import { noSnapshot, noSubscription } from "@/client/no-subscription";
import type { RoomClient } from "@/client/room-client";
import { play } from "@/client/sound";
import type { GameView, QuestCard } from "@/shared/views";

export interface QuestHand {
  toPlay: boolean;
  open: boolean;
  played: boolean;
  fresh: boolean;
  show: () => void;
  playCard: (card: QuestCard) => void;
}

export function useQuestHand(view: GameView, client: RoomClient): QuestHand {
  const { phase } = view;
  const round = `${view.questIndex}:${view.proposals.length}`;
  const [opened, setOpened] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);

  const onTeam = phase.name === "quest" && phase.onTeam;
  const played =
    onTeam && (phase.playedIds.includes(view.you.id) || sent === round);
  const toPlay = onTeam && !played;
  const open = toPlay && opened === round;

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
