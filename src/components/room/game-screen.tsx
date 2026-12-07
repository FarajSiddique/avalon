import type { RoomClient } from "@/client/room-client";
import type { GameView } from "@/shared/views";
import { RoleScreen } from "@/components/role/role-screen";
import { HoldingPanel } from "@/components/table/holding-panel";
import { TableScreen } from "@/components/table/table-screen";

/**
 * The game, by phase: the role reveal, a table step, or the holding panel
 * for the phases Phase 3 does not draw yet. Every screen reads the view
 * and sends `game:action`; nothing here keeps game state.
 */
export function GameScreen({
  view,
  client,
}: {
  view: GameView;
  client: RoomClient;
}) {
  const { phase } = view;

  switch (phase.name) {
    case "role_reveal":
      return <RoleScreen view={view} phase={phase} client={client} />;
    case "team_building":
    case "team_vote":
    case "quest":
      return <TableScreen view={view} phase={phase} client={client} />;
    case "lady":
    case "assassination":
    case "game_over":
      return <HoldingPanel view={view} />;
  }
}
