import type { RoomClient } from "@/client/room-client";
import type { GameView } from "@/shared/views";
import { RoleScreen } from "@/components/role/role-screen";
import { HoldingPanel } from "@/components/table/holding-panel";
import { TableScreen } from "@/components/table/table-screen";
import { useTableReveal } from "@/components/table/use-table-reveal";

/**
 * The game, by phase: the role reveal, a table step, or the holding panel
 * for the phases Phase 3 does not draw yet. Every screen reads the view
 * and sends `game:action`; nothing here keeps game state. The reveal layer
 * lives here, over every phase, so the vote or quest that ends the game (or
 * hands it to a phase not drawn yet) still shows.
 */
export function GameScreen({
  view,
  link,
  client,
}: {
  view: GameView;
  /** Which socket sent `view` (see RoomSnapshot). */
  link: number;
  client: RoomClient;
}) {
  const { phase } = view;
  const reveal = useTableReveal(view, link);

  switch (phase.name) {
    case "role_reveal":
      return <RoleScreen view={view} phase={phase} client={client} />;
    case "team_building":
    case "team_vote":
    case "quest":
      return (
        <TableScreen
          view={view}
          phase={phase}
          client={client}
          reveal={reveal}
        />
      );
    case "lady":
    case "assassination":
    case "game_over":
      return <HoldingPanel view={view} reveal={reveal} />;
  }
}
