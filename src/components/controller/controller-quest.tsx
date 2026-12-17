import type { RoomClient } from "@/client/room-client";
import type { GameView } from "@/shared/views";
import { LockedNote } from "@/components/table/locked-note";
import { QuestHandPanel } from "@/components/table/quest-hand-panel";
import { useQuestHand } from "@/components/table/use-quest-hand";
import { ActionTitle } from "./action-title";
import { ActTimer } from "./act-timer";
import { EyesUp } from "./eyes-up";
import { useTimesUp } from "./use-times-up";

type QuestPhase = Extract<GameView["phase"], { name: "quest" }>;

export function ControllerQuest({
  view,
  phase,
  client,
}: {
  view: GameView;
  phase: QuestPhase;
  client: RoomClient;
}) {
  const hand = useQuestHand(view, client);
  const timesUp = useTimesUp(view);

  if (!phase.onTeam) {
    return <EyesUp />;
  }

  return (
    <>
      <ActionTitle title="Play your card in secret">
        The cards are shuffled before they turn, so nobody learns whose was
        whose.
      </ActionTitle>
      {hand.played ? (
        <LockedNote>Card played.</LockedNote>
      ) : (
        <>
          <ActTimer view={view} step="quest" />
          <QuestHandPanel
            hand={hand}
            mustSucceed={view.you.alignment === "good"}
            disabled={timesUp}
          />
        </>
      )}
    </>
  );
}
