import { useCallback, useState } from "react";
import type { RoomClient } from "@/client/room-client";
import { isController, useTableHere } from "@/client/table-here";
import type { ProtocolError } from "@/shared/protocol";
import type { GameView } from "@/shared/views";
import { ControllerScreen } from "@/components/controller/controller-screen";
import { useControllerHold } from "@/components/controller/use-controller-hold";
import { useTableReveal } from "@/components/table/use-table-reveal";
import { EndGameSheet } from "./end-game-sheet";
import { GameScreen } from "./game-screen";

interface Shown {
  controller: boolean;
  here: boolean;
}

export function GameLayout({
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
  const here = useTableHere();
  const held = useControllerHold(view, link);
  const wanted = isController(view, here);
  const [shown, setShown] = useState<Shown>({ controller: wanted, here });
  const reveal = useTableReveal(view, link, shown.controller);
  const [confirming, setConfirming] = useState(false);
  const openConfirm = useCallback(() => setConfirming(true), []);
  const closeConfirm = useCallback(() => setConfirming(false), []);
  const revealing =
    reveal !== null && (reveal.kind !== "ending" || reveal.moving);
  let { controller } = shown;

  if (
    controller !== wanted &&
    (shown.here !== here || !(held.holding || revealing))
  ) {
    controller = wanted;
    setShown({ controller, here });
  } else if (shown.here !== here) {
    setShown({ controller, here });
  }

  const endingShown =
    view.phase.name === "game_over" &&
    (controller ? !held.holding : reveal?.kind === "ending");
  const endable = view.you.isHost && !endingShown;

  if (confirming && !endable) {
    setConfirming(false);
  }

  const onEndGame = endable ? openConfirm : undefined;

  return (
    <>
      {controller ? (
        <ControllerScreen
          view={view}
          client={client}
          held={held}
          error={error}
          onEndGame={onEndGame}
        />
      ) : (
        <GameScreen
          view={view}
          link={link}
          client={client}
          error={error}
          reveal={reveal}
          onward={onward}
          onEndGame={onEndGame}
        />
      )}
      {confirming && endable ? (
        <EndGameSheet onEnd={client.end} onClose={closeConfirm} />
      ) : null}
    </>
  );
}
