import { useCallback, useMemo, useRef, useState } from "react";
import { cssVars } from "@/client/css-vars";
import type { RoomClient } from "@/client/room-client";
import { play } from "@/client/sound";
import { useCountCues } from "@/client/use-count-cues";
import { useTurnTitle } from "@/client/use-turn-title";
import type { GameView } from "@/shared/views";
import {
  IconArrowRight,
  IconCheck,
  IconEyeOff,
  IconHold,
} from "@/components/ui/icons";
import {
  useStagePlay,
  useStagePlayers,
  useStageSlot,
} from "@/components/stage/stage-context";
import { StageTags } from "@/components/stage/stage-tags";
import { useArrived } from "@/components/stage/use-arrived";
import {
  turnTitle,
  waitingIds,
  waitingLine,
} from "@/components/table/game-words";
import { useTablePlayers } from "@/components/table/use-table-players";
import type { TablePlay } from "@/components/three/types";
import { RoleFace } from "./role-face";
import { SkyCard } from "./sky-card";

type RoleReveal = Extract<GameView["phase"], { name: "role_reveal" }>;

/** When an overlay rises in, after the screen has arrived. */
function at(ms: number) {
  return cssVars({ "--arrive-at": `${ms}ms` });
}

const ROLE_PLAY: TablePlay = {
  shot: "role",
  leaderId: null,
  teamIds: [],
  cards: null,
  cardsShown: 0,
};

/**
 * The role reveal: the camera sits low behind your seat and the face-down
 * sky card lies over the scene. Press and hold to read it; let go and it is
 * gone from the page. "Continue to the table" waits for one hold, then
 * sends `confirm_role`. The table opens when everyone has confirmed.
 *
 * Nothing here differs by role at rest: the card's words are rendered only
 * while it is held, and the look, sound and title are the same for all.
 */
export function RoleScreen({
  view,
  phase,
  client,
}: {
  view: GameView;
  phase: RoleReveal;
  client: RoomClient;
}) {
  const focus = useRef<HTMLDivElement>(null);

  useStageSlot({ mode: "role", reveal: "whole", fade: 0 }, focus);
  const players = useTablePlayers(view);

  useStagePlayers(players);
  useStagePlay(ROLE_PLAY);

  const arrived = useArrived("role");
  const [heldOnce, setHeldOnce] = useState(false);
  const onHold = useCallback(() => setHeldOnce(true), []);
  const [sending, setSending] = useState(false);
  const { confirmedIds, youConfirmed } = phase;
  const othersConfirmed = confirmedIds.filter((id) => id !== view.you.id);
  const away = view.players.filter((p) => !p.connected).length;

  useCountCues(othersConfirmed.length, "vote-in");
  useCountCues(away, "away", "back");
  useTurnTitle(turnTitle(view));

  const waiting = useMemo(
    () => waitingLine(view, waitingIds(view), { skipYou: true }),
    [view],
  );

  const confirm = () => {
    setSending(true);
    play("confirm");
    void client.act({ type: "confirm_role" }).then(() => setSending(false));
  };

  // Hidden (not just transparent) until then, so nothing can be pressed.
  const shown = arrived ? "sl-overlay-in" : "invisible";

  return (
    <main
      className="relative z-10 flex h-[calc(100dvh-2.75rem)] flex-col overflow-hidden"
      data-role-stage={arrived ? "arrived" : "waiting"}
      data-confirmed={youConfirmed}
    >
      <StageTags players={players} />

      {/* The table's place, fixed so a held card never reframes the scene. */}
      <div
        ref={focus}
        data-stage-slot="role"
        className="pointer-events-none absolute inset-x-0 top-[7.5rem] bottom-[25rem] lg:top-56 lg:right-[28rem] lg:bottom-0"
      />

      <header
        className={`${shown} relative px-4 pt-4 lg:absolute lg:top-8 lg:left-8 lg:max-w-[30rem] lg:p-0`}
        style={at(0)}
      >
        <div className="sl-over-scene">
          {/* Clear of the sound toggle in the top corner on a phone. */}
          <p className="sl-eyebrow pr-32 lg:pr-0">For your eyes only</p>
          <h1 className="font-display mt-0.5 text-[1.75rem] leading-tight font-medium lg:text-5xl">
            Your role
          </h1>
          <p className="text-ink mt-3 flex items-start gap-2 text-base leading-snug lg:text-lg">
            <IconEyeOff size={20} className="text-accent mt-0.5 shrink-0" />
            <span>
              <strong className="font-extrabold">
                Keep this screen to yourself.
              </strong>{" "}
              Look only when no one else can see, and stop sharing your screen
              on the call.
            </span>
          </p>
        </div>
      </header>

      <section
        aria-label="Your role card"
        className={`${shown} absolute inset-x-0 bottom-0 flex flex-col [--skycard-height:260px] lg:inset-x-auto lg:top-6 lg:right-6 lg:bottom-6 lg:w-[26rem] lg:justify-end lg:[--skycard-height:480px]`}
        style={at(140)}
      >
        <div className="px-4 pb-3 lg:px-0">
          <SkyCard onHold={onHold}>
            <RoleFace view={view} />
          </SkyCard>
        </div>

        <div className="sl-panel flex flex-col gap-2.5 rounded-b-none border-b-0 px-4 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom))] lg:rounded-b-[var(--corner-lg)] lg:border-b lg:px-5 lg:pb-5">
          <p className="flex items-center justify-between gap-3 text-base font-bold">
            <span>
              {confirmedIds.length} of {view.players.length} have confirmed
            </span>
            <span className="flex items-center gap-1.5" aria-hidden="true">
              {view.players.map((player) => (
                <span
                  key={player.id}
                  className="sl-pip"
                  data-on={confirmedIds.includes(player.id)}
                />
              ))}
            </span>
          </p>
          {youConfirmed ? null : (
            <button
              type="button"
              className="sl-btn sl-btn--primary w-full"
              disabled={!heldOnce || sending}
              aria-describedby="role-continue-why"
              onClick={confirm}
            >
              Continue to the table
              {heldOnce ? <IconArrowRight size={18} /> : null}
            </button>
          )}
          {/* Swapped, not removed, so the bar keeps its height under a finger. */}
          <p
            id="role-continue-why"
            role="status"
            aria-live="polite"
            className="text-ink-muted flex items-center gap-2 text-base leading-snug"
          >
            {youConfirmed ? (
              <>
                <IconCheck size={18} className="text-success shrink-0" />
                <span>You&rsquo;re ready. {waiting}</span>
              </>
            ) : heldOnce ? (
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
        </div>
      </section>
    </main>
  );
}
