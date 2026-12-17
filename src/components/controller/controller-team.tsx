import { useState } from "react";
import type { RoomClient } from "@/client/room-client";
import type { GameView } from "@/shared/views";
import { IconArrowRight } from "@/components/ui/icons";
import { TeamList } from "@/components/table/team-list";
import { useLeaderDraft } from "@/components/table/use-leader-draft";
import { ActionTitle } from "./action-title";
import { ActTimer } from "./act-timer";
import { choosingLine } from "./controller-words";
import { EyesUp } from "./eyes-up";
import { useTimesUp } from "./use-times-up";

type TeamBuilding = Extract<GameView["phase"], { name: "team_building" }>;

export function ControllerTeam({
  view,
  phase,
  client,
}: {
  view: GameView;
  phase: TeamBuilding;
  client: RoomClient;
}) {
  const draft = useLeaderDraft(view, client);
  const timesUp = useTimesUp(view);
  const [proposing, setProposing] = useState<string | null>(null);
  const round = `${view.questIndex}:${view.proposals.length}`;

  if (view.leaderId !== view.you.id) {
    return <EyesUp line={choosingLine(view)} />;
  }

  const propose = () => {
    setProposing(round);
    void client
      .act({ type: "propose_team", playerIds: [...draft.ids] })
      .then((ok) => {
        if (!ok) {
          setProposing(null);
        }
      });
  };

  return (
    <>
      <ActionTitle title="Choose your team">
        {draft.complete
          ? "Tap someone again to take them off."
          : "Tap a player. You may choose yourself."}
      </ActionTitle>
      <ActTimer view={view} step="team_building" />
      <p className="text-base font-bold" data-waiting="">
        {draft.ids.length} of {phase.teamSize} chosen
      </p>
      <TeamList
        view={view}
        picked={draft.ids}
        onPick={draft.toggle ?? undefined}
      />
      <button
        type="button"
        className="sl-btn sl-btn--primary w-full"
        disabled={!draft.complete || proposing === round || timesUp}
        onClick={propose}
      >
        Propose this team
        <IconArrowRight size={18} />
      </button>
    </>
  );
}
