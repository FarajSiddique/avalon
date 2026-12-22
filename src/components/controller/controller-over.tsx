import type { RoomClient } from "@/client/room-client";
import type { ProtocolError } from "@/shared/protocol";
import type { GameView } from "@/shared/views";
import { IconArrowRight } from "@/components/ui/icons";
import { hostWaitLine } from "@/components/table/end-words";
import { ControllerResult } from "./controller-result";
import { winnerLine } from "./controller-words";
import { EyesUp } from "./eyes-up";

type GameOver = Extract<GameView["phase"], { name: "game_over" }>;

export function ControllerOver({
  view,
  phase,
  client,
  error,
}: {
  view: GameView;
  phase: GameOver;
  client: RoomClient;
  error: ProtocolError | null;
}) {
  return (
    <>
      <ControllerResult line={winnerLine(phase.winner)} />
      {view.you.isHost ? (
        <div className="flex flex-col gap-1.5">
          <h1 className="sr-only">The end of the game</h1>
          <button
            type="button"
            className="sl-btn sl-btn--primary w-full"
            onClick={client.reset}
          >
            Back to lobby
            <IconArrowRight size={18} />
          </button>
          <p className="text-ink-muted text-center text-sm leading-snug">
            Same seats. Everyone readies up again.
          </p>
        </div>
      ) : (
        <EyesUp line={hostWaitLine(view)} />
      )}
      {error ? (
        <p role="alert" className="text-fail text-center text-base">
          {error.message}
        </p>
      ) : null}
      <button
        type="button"
        className="sl-btn sl-btn--ghost w-full"
        onClick={client.leave}
      >
        Leave room
      </button>
    </>
  );
}
