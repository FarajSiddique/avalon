import type { RoomClient } from "@/client/room-client";
import type { GameView } from "@/shared/views";
import { IconEye } from "@/components/ui/icons";
import { HoldConfirmButton } from "@/components/table/hold-confirm-button";
import { LadyPickList } from "@/components/table/lady-pick-list";
import {
  examineLabel,
  ladyProblemLine,
  ladyTurnWords,
  type LadyPhase,
} from "@/components/table/lady-words";
import { useLadyPick } from "@/components/table/use-lady-pick";
import { ActionTitle } from "./action-title";
import { EyesUp } from "./eyes-up";

export function ControllerLady({
  view,
  phase,
  client,
}: {
  view: GameView;
  phase: LadyPhase;
  client: RoomClient;
}) {
  const lady = useLadyPick(view, phase, client);
  const holder = lady.holder;

  if (!holder) {
    return <EyesUp />;
  }

  const words = ladyTurnWords(view, phase);
  const label = examineLabel(view, lady.pickId);

  return (
    <>
      <ActionTitle title={words.title}>{words.body}</ActionTitle>
      <LadyPickList
        view={view}
        phase={holder}
        pickId={lady.pickId}
        disabled={lady.sent}
        onPick={lady.pick}
      />
      {lady.sent ? (
        <button
          type="button"
          className="sl-btn sl-btn--primary w-full"
          disabled
        >
          The Lady is looking…
        </button>
      ) : lady.pickId ? (
        <HoldConfirmButton
          key={lady.pickId}
          label={label}
          icon={<IconEye size={18} />}
          tone="lady"
          disabled={false}
          onConfirm={lady.confirm}
        />
      ) : (
        <button
          type="button"
          className="sl-btn sl-btn--primary w-full"
          disabled
        >
          {label}
        </button>
      )}
      {lady.problem ? (
        <p role="alert" className="text-fail text-center text-base">
          {ladyProblemLine(lady.problem)}
        </p>
      ) : null}
    </>
  );
}
