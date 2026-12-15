import type { RoomClient } from "@/client/room-client";
import { useChangeCue } from "@/client/use-change-cue";
import type { ProtocolError } from "@/shared/protocol";
import type { GameView } from "@/shared/views";
import { RoleScreen } from "@/components/role/role-screen";
import { EndScreen } from "@/components/table/end-screen";
import { TableScreen } from "@/components/table/table-screen";
import { useFinalLead } from "@/components/table/use-final-lead";
import { useTableReveal } from "@/components/table/use-table-reveal";

export function GameScreen({
  view,
  link,
  client,
  error,
  onward,
}: {
  view: GameView;
  link: number;
  client: RoomClient;
  error: ProtocolError | null;
  onward?: () => void;
}) {
  const { phase } = view;
  const reveal = useTableReveal(view, link);
  const finalLead = useFinalLead(view);

  useChangeCue(String(view.ladyLog.length), link, "lady-pass");
  const leader =
    phase.name === "team_building" && !reveal ? view.leaderId : null;

  useChangeCue(leader ?? "", link, leader ? "crown" : null);

  switch (phase.name) {
    case "role_reveal":
      return (
        <RoleScreen view={view} phase={phase} client={client} link={link} />
      );
    case "team_building":
    case "team_vote":
    case "quest":
      return (
        <TableScreen
          view={view}
          phase={phase}
          client={client}
          reveal={reveal?.kind === "ending" ? null : reveal}
          link={link}
        />
      );
    case "lady":
    case "assassination":
    case "game_over":
      return (
        <EndScreen
          view={view}
          phase={phase}
          client={client}
          reveal={reveal}
          error={error}
          finalLead={finalLead}
          onward={onward}
          link={link}
        />
      );
  }
}
