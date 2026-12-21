import { useCallback, useState } from "react";
import type { RoomClient } from "@/client/room-client";
import { play, roleStars } from "@/client/sound";
import type { GameView } from "@/shared/views";
import { IconArrowRight, IconCheck, IconHold } from "@/components/ui/icons";
import { RoleFace } from "@/components/role/role-face";
import { SkyCard } from "@/components/role/sky-card";
import { waitingIds, waitingLine } from "@/components/table/game-words";
import { ActionTitle } from "./action-title";
import { EyesUp } from "./eyes-up";

type RoleReveal = Extract<GameView["phase"], { name: "role_reveal" }>;

export function ControllerRole({
  view,
  phase,
  client,
}: {
  view: GameView;
  phase: RoleReveal;
  client: RoomClient;
}) {
  const [heldOnce, setHeldOnce] = useState(false);
  const onHold = useCallback(() => setHeldOnce(true), []);
  const [sending, setSending] = useState(false);

  if (phase.youConfirmed) {
    const waiting = waitingLine(view, waitingIds(view), { skipYou: true });

    return <EyesUp line={`You’re ready. ${waiting}`.trim()} />;
  }

  const confirm = () => {
    setSending(true);
    play("confirm");
    void client.act({ type: "confirm_role" }).then(() => setSending(false));
  };

  return (
    <>
      <ActionTitle title="Your role">Keep this screen to yourself.</ActionTitle>
      <div className="[--skycard-height:300px]">
        <SkyCard onHold={onHold} stars={roleStars(view.you.role)}>
          <RoleFace view={view} />
        </SkyCard>
      </div>
      <button
        type="button"
        className="sl-btn sl-btn--primary w-full"
        disabled={!heldOnce || sending}
        aria-describedby="controller-role-why"
        onClick={confirm}
      >
        I&rsquo;m ready
        {heldOnce ? <IconArrowRight size={18} /> : null}
      </button>
      <p
        id="controller-role-why"
        role="status"
        aria-live="polite"
        className="text-ink-muted flex items-center gap-2 text-base leading-snug"
      >
        {heldOnce ? (
          <>
            <IconCheck size={18} className="text-success shrink-0" />
            You have seen your role.
          </>
        ) : (
          <>
            <IconHold size={18} className="text-accent shrink-0" />
            Hold the card first.
          </>
        )}
      </p>
    </>
  );
}
