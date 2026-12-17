import { useState } from "react";
import type { RoomClient } from "@/client/room-client";
import { play } from "@/client/sound";
import type { GameView, Vote } from "@/shared/views";
import { IconApprove, IconReject } from "@/components/ui/icons";
import { LockedNote } from "@/components/table/locked-note";
import { VoteChoices } from "@/components/table/vote-choices";
import { ActionTitle } from "./action-title";
import { ActTimer } from "./act-timer";
import { proposalLine } from "./controller-words";
import { useTimesUp } from "./use-times-up";

type TeamVote = Extract<GameView["phase"], { name: "team_vote" }>;

export function ControllerVote({
  view,
  phase,
  client,
}: {
  view: GameView;
  phase: TeamVote;
  client: RoomClient;
}) {
  const round = `${view.questIndex}:${view.proposals.length}`;
  const [sent, setSent] = useState<{ round: string; vote: Vote } | null>(null);
  const timesUp = useTimesUp(view);
  const yourVote = phase.yourVote ?? (sent?.round === round ? sent.vote : null);

  const cast = (vote: Vote) => {
    play("vote-lock");
    setSent({ round, vote });
    void client.act({ type: "vote", vote }).then((ok) => {
      if (!ok) {
        setSent(null);
      }
    });
  };

  const approve = yourVote === "approve";

  return (
    <>
      <ActionTitle title="Vote on the team">
        {proposalLine(view, phase.teamIds)}
      </ActionTitle>
      {yourVote ? (
        <LockedNote>
          Vote locked.
          <span
            className={`inline-flex items-center gap-1 ${approve ? "text-success" : "text-fail"}`}
            data-your-vote={yourVote}
          >
            {approve ? <IconApprove size={18} /> : <IconReject size={18} />}
            <span className="text-ink">{approve ? "Approve" : "Reject"}</span>
          </span>
        </LockedNote>
      ) : (
        <>
          <ActTimer view={view} step="team_vote" />
          <VoteChoices
            disabled={sent?.round === round || timesUp}
            onVote={cast}
          />
        </>
      )}
    </>
  );
}
