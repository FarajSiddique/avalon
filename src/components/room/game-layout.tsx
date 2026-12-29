import { useCallback, useState } from "react";
import type { RoomClient } from "@/client/room-client";
import { isController, useTableHere } from "@/client/table-here";
import type { ProtocolError } from "@/shared/protocol";
import type { GameView } from "@/shared/views";
import { ControllerScreen } from "@/components/controller/controller-screen";
import { useControllerHold } from "@/components/controller/use-controller-hold";
import { useTableReveal } from "@/components/table/use-table-reveal";
import { EndGameSheet } from "./end-game-sheet";
import { GameMenuButton } from "./game-menu-button";
import { GameMenuSheet } from "./game-menu-sheet";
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
  const [open, setOpen] = useState<"menu" | "confirm" | null>(null);
  const openMenu = useCallback(() => setOpen("menu"), []);
  const openConfirm = useCallback(() => setOpen("confirm"), []);
  const close = useCallback(() => setOpen(null), []);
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

  const over = view.phase.name === "game_over";
  const [wasOver, setWasOver] = useState(over);

  if (wasOver !== over) {
    setWasOver(over);

    if (wasOver) {
      setOpen(null);
    }
  }

  const endingShown =
    over && (controller ? !held.holding : reveal?.kind === "ending");
  const endable = view.you.isHost && !endingShown;

  if (open === "confirm" && !endable) {
    setOpen(null);
  }

  return (
    <>
      {controller ? (
        <ControllerScreen
          view={view}
          client={client}
          held={held}
          error={error}
        />
      ) : (
        <GameScreen
          view={view}
          link={link}
          client={client}
          error={error}
          reveal={reveal}
          onward={onward}
        />
      )}
      <GameMenuButton
        open={open === "menu"}
        controller={controller}
        onPress={openMenu}
      />
      {open === "menu" ? (
        <GameMenuSheet
          view={view}
          controller={controller}
          endingShown={endingShown}
          onEndGame={endable ? openConfirm : undefined}
          onClose={close}
        />
      ) : null}
      {open === "confirm" && endable ? (
        <EndGameSheet onEnd={client.end} onClose={close} />
      ) : null}
    </>
  );
}
