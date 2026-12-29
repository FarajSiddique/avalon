import type { ReactNode } from "react";
import type { RoomClient } from "@/client/room-client";
import { useQuiet } from "@/client/sound";
import { useTurnClock } from "@/client/use-turn-clock";
import { useTurnTitle } from "@/client/use-turn-title";
import type { ProtocolError } from "@/shared/protocol";
import type { GameView } from "@/shared/views";
import { RolePeek } from "@/components/role/role-peek";
import { EndGameButton } from "@/components/room/end-game-button";
import { CutText } from "@/components/table/cut-text";
import { turnTitle } from "@/components/table/game-words";
import { countdownTitle } from "@/components/table/timer-words";
import { ControllerAnswer } from "./controller-answer";
import { ControllerAssassin } from "./controller-assassin";
import { ControllerLady } from "./controller-lady";
import { ControllerOver } from "./controller-over";
import { ControllerQuest } from "./controller-quest";
import { ControllerResult } from "./controller-result";
import { ControllerRole } from "./controller-role";
import { ControllerTeam } from "./controller-team";
import { ControllerVote } from "./controller-vote";
import { stepEyebrow } from "./controller-words";
import { EyesUp } from "./eyes-up";
import { TableHereSwitch } from "./table-here-switch";
import type { Held } from "./use-controller-hold";

function PhaseAction({
  view,
  client,
  error,
}: {
  view: GameView;
  client: RoomClient;
  error: ProtocolError | null;
}) {
  const { phase } = view;

  switch (phase.name) {
    case "role_reveal":
      return <ControllerRole view={view} phase={phase} client={client} />;
    case "team_building":
      return <ControllerTeam view={view} phase={phase} client={client} />;
    case "team_vote":
      return <ControllerVote view={view} phase={phase} client={client} />;
    case "quest":
      return <ControllerQuest view={view} phase={phase} client={client} />;
    case "lady":
      return <ControllerLady view={view} phase={phase} client={client} />;
    case "assassination":
      return <ControllerAssassin view={view} phase={phase} client={client} />;
    case "game_over":
      return (
        <ControllerOver
          view={view}
          phase={phase}
          client={client}
          error={error}
        />
      );
  }
}

export function ControllerScreen({
  view,
  client,
  held,
  error,
  onEndGame,
}: {
  view: GameView;
  client: RoomClient;
  held: Held;
  error: ProtocolError | null;
  onEndGame?: () => void;
}) {
  useQuiet(true);
  const remaining = useTurnClock(view.turn);
  const title = held.holding ? null : turnTitle(view);

  useTurnTitle(
    countdownTitle(title, remaining === null ? null : remaining / 1000),
  );
  const name = view.players.find((p) => p.id === view.you.id)?.name ?? "";
  let action: ReactNode;

  if (held.holding) {
    action = <EyesUp />;
  } else if (held.answer) {
    action = (
      <ControllerAnswer
        view={view}
        answer={held.answer}
        onDone={held.dismissAnswer}
      />
    );
  } else {
    action = (
      <>
        {held.result ? <ControllerResult line={held.result} /> : null}
        <PhaseAction
          key={`${view.phase.name}:${view.questIndex}:${view.proposals.length}`}
          view={view}
          client={client}
          error={error}
        />
      </>
    );
  }

  return (
    <main
      className="relative z-10 mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      data-testid="controller"
      data-controller={view.phase.name}
      data-holding={held.holding ? (held.reveal ?? "") : undefined}
    >
      <header className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="sl-eyebrow">Room code</p>
          <p className="sl-code sl-code--compact" data-controller-code="">
            {view.code}
          </p>
        </div>
        <p
          className="font-display min-w-0 truncate text-right text-xl leading-tight font-medium"
          data-controller-name=""
        >
          <span className="sr-only">You are </span>
          <CutText view={view} text={name} />
        </p>
      </header>

      <section
        aria-label="Your move"
        className="flex flex-1 flex-col justify-center gap-4"
        data-controller-action=""
      >
        {held.holding || held.answer ? null : (
          <p className="sl-eyebrow">{stepEyebrow(view)}</p>
        )}
        {action}
      </section>

      <footer className="sl-panel flex flex-col gap-2 px-3 pt-3 pb-1">
        <div className="flex">
          <RolePeek view={view} />
        </div>
        <TableHereSwitch />
        {onEndGame ? (
          <EndGameButton onPress={onEndGame} className="py-2" />
        ) : null}
      </footer>
    </main>
  );
}
