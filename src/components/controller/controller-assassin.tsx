import { useState } from "react";
import type { RoomClient } from "@/client/room-client";
import { play } from "@/client/sound";
import type { GameView, PlayerId } from "@/shared/views";
import { IconTarget } from "@/components/ui/icons";
import { CandidateList } from "@/components/table/candidate-list";
import { assassinationWords, nameButton } from "@/components/table/end-words";
import { HoldConfirmButton } from "@/components/table/hold-confirm-button";
import { LockedNote } from "@/components/table/locked-note";
import { ActionTitle } from "./action-title";
import { EyesUp } from "./eyes-up";

type Assassination = Extract<GameView["phase"], { name: "assassination" }>;

export function ControllerAssassin({
  view,
  phase,
  client,
}: {
  view: GameView;
  phase: Assassination;
  client: RoomClient;
}) {
  const [pickId, setPickId] = useState<PlayerId | null>(null);
  const [sent, setSent] = useState(false);
  const assassin = "assassinId" in phase ? phase : null;

  if (!assassin) {
    return <EyesUp />;
  }

  const words = assassinationWords(true);

  const pick = (id: PlayerId) => {
    if (!assassin.candidateIds.includes(id) || sent) {
      return;
    }

    if (id !== pickId) {
      play("assassin-aim");
    }

    setPickId(id);
  };

  const confirm = () => {
    if (!pickId) {
      return;
    }

    setSent(true);
    void client.act({ type: "assassinate", targetId: pickId }).then((ok) => {
      if (!ok) {
        setSent(false);
      }
    });
  };

  return (
    <>
      <ActionTitle title={words.title}>{words.rule}</ActionTitle>
      <CandidateList
        view={view}
        candidateIds={assassin.candidateIds}
        pickId={pickId}
        disabled={sent}
        onPick={pick}
      />
      {sent ? (
        <LockedNote>Your guess is in.</LockedNote>
      ) : (
        <HoldConfirmButton
          key={pickId ?? "none"}
          label={nameButton(view, pickId)}
          icon={<IconTarget size={18} />}
          disabled={!pickId}
          onConfirm={confirm}
        />
      )}
    </>
  );
}
