import type { TableStep } from "@/design/directions";
import { tableViews } from "@/design/mock";
import { useGamePlayers, useGameView } from "../stage/game-players";
import { useStagePlayers } from "@/components/stage/stage-context";
import { TableStageStep } from "./table-stage-steps";

export function TableStageScreen({ step }: { step: TableStep }) {
  const view = useGameView(tableViews[step]);
  const players = useGamePlayers(view);

  useStagePlayers(players);

  return <TableStageStep step={step} view={view} players={players} />;
}
