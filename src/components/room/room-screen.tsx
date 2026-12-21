import { Link, Navigate } from "@tanstack/react-router";
import { useId, useRef, useState } from "react";
import { focusField, nameProblem } from "@/client/form-field";
import { useHydrated } from "@/client/use-hydrated";
import { useAmbience } from "@/client/sound";
import { useRoom } from "@/client/use-room";
import { useWebGLGate } from "@/client/use-webgl-gate";
import { useWakeLock } from "@/client/wake-lock";
import { useStageSlot, useStageStatus } from "@/components/stage/stage-context";
import { NoWebGLNotice } from "@/components/ui/no-webgl-notice";
import { LobbyScreen } from "@/components/lobby/lobby-screen";
import {
  useEndingPlaying,
  useEndingUnseen,
} from "@/components/table/ending-hold";
import { IconArrowRight, IconRing, IconStar } from "@/components/ui/icons";
import { normalizeName } from "@/shared/constants";
import { ConnectionStatus } from "./connection-status";
import { GameScreen } from "./game-screen";
import { HostNotice } from "./host-notice";
import { ScreenRequestSheet } from "./screen-request-sheet";
import { closedMessage } from "@/shared/copy";
import type { GameView, RoomCode } from "@/shared/views";

interface KeptEnding {
  view: GameView;
  left: boolean;
}

export function RoomScreen({ code }: { code: RoomCode }) {
  const gate = useWebGLGate();

  if (gate !== "ok") {
    return gate === "none" ? <NoWebGLNotice /> : null;
  }

  return <RoomSession code={code} />;
}

function RoomSession({ code }: { code: RoomCode }) {
  const room = useRoom(code);
  const hydrated = useHydrated();
  const stageFailed = useStageStatus() === "failed";
  const seated = room.status === "seated" && room.view !== null;
  const behind = useRef<HTMLDivElement>(null);
  const playing = useEndingPlaying();
  const unseen = useEndingUnseen();
  const [ending, setEnding] = useState<GameView | null>(null);
  const [kept, setKept] = useState<KeptEnding | null>(null);
  const live = room.view;

  if (live?.stage === "game") {
    const over = live.phase.name === "game_over" ? live : null;

    if (over !== ending) {
      setEnding(over);
    }
  }

  const reset = live?.stage === "lobby" ? ending : null;
  let keeping = kept;

  if (reset && unseen && kept?.view !== reset) {
    keeping = { view: reset, left: false };
    setKept(keeping);
  }

  const waiting = reset !== null && keeping?.view === reset && !keeping.left;
  const view = reset && (playing || waiting) ? reset : live;
  const onward =
    reset && waiting ? () => setKept({ view: reset, left: true }) : undefined;

  useAmbience(seated && !stageFailed);
  useWakeLock(
    seated && live?.stage === "game" && live.phase.name !== "game_over",
  );

  useStageSlot(
    seated || stageFailed ? null : { mode: "lobby", reveal: "whole", fade: 0 },
    behind,
  );
  const nameId = useId();
  const nameErrorId = useId();
  const [nameError, setNameError] = useState<string | null>(null);
  const [seenError, setSeenError] = useState<typeof room.error>(null);
  const [editedSinceJoin, setEditedSinceJoin] = useState(false);
  const serverError =
    editedSinceJoin || room.error === seenError ? null : room.error;
  const nameMessage = nameError ?? serverError?.message ?? null;

  if (room.status === "closed" && room.closedReason === "left") {
    return <Navigate to="/" />;
  }

  if (stageFailed) {
    return <NoWebGLNotice onReload={() => window.location.reload()} />;
  }

  const requests = seated ? (view?.you.screenRequests ?? []) : [];
  const [asking] = requests;
  const notice = (
    <>
      <HostNotice notice={room.notice} onDone={room.client.dismissNotice} />
      {asking ? (
        <ScreenRequestSheet
          key={asking}
          screenId={asking}
          more={requests.length - 1}
          onAnswer={(allow) => room.client.admitScreen(asking, allow)}
        />
      ) : null}
    </>
  );

  if (seated && view?.stage === "game") {
    return (
      <>
        <GameScreen
          view={view}
          link={room.link}
          client={room.client}
          error={room.error}
          onward={onward}
        />
        {notice}
      </>
    );
  }

  if (seated && view?.stage === "lobby") {
    return (
      <>
        <LobbyScreen
          view={view}
          client={room.client}
          error={room.error}
          online={room.online}
        />
        {notice}
      </>
    );
  }

  return (
    <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 pt-7 pb-8 lg:pt-16">
      <div
        ref={behind}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
      />
      <header className="sl-rise sl-seq sl-over-scene">
        <p className="sl-eyebrow">Room code</p>
        <h1 className="sl-code mt-2" data-testid="room-code">
          {code}
        </h1>
        {room.status !== "closed" && (
          <p className="text-ink-muted mt-3 text-base leading-snug">
            Others join at this page&apos;s address or with the room code.
          </p>
        )}
      </header>

      {room.status === "connecting" && (
        <p
          className="text-ink-muted inline-flex items-center gap-2"
          role="status"
        >
          <IconRing size={18} />
          Connecting…
        </p>
      )}

      {room.status === "closed" && (
        <div
          className="sl-panel sl-rise sl-seq flex flex-col gap-4 p-5"
          role="alert"
        >
          <p className="text-lg">{closedMessage(room.closedReason)}</p>
          <Link to="/" className="sl-btn sl-btn--primary w-full">
            <IconStar size={18} />
            {room.closedReason === "kicked"
              ? "Back to home"
              : "Start a new room"}
          </Link>
        </div>
      )}

      {room.status === "needs_name" && (
        <form
          noValidate
          className="sl-panel sl-rise sl-seq flex flex-col gap-4 p-5"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const value = new FormData(form).get("table-name");
            const name = normalizeName(typeof value === "string" ? value : "");

            const problem = nameProblem(name);

            setSeenError(room.error);
            setEditedSinceJoin(false);
            setNameError(problem);

            if (problem) {
              focusField(form, "table-name");

              return;
            }

            room.join(name);
          }}
        >
          <div>
            <label htmlFor={nameId} className="sl-label">
              Your name
            </label>
            <input
              id={nameId}
              name="table-name"
              type="text"
              className="sl-input"
              placeholder="What the table calls you"
              autoComplete="off"
              autoCapitalize="words"
              spellCheck={false}
              enterKeyHint="go"
              required
              aria-invalid={nameMessage !== null}
              aria-describedby={nameErrorId}
              onInput={() => {
                setNameError(null);
                setEditedSinceJoin(true);
              }}
            />
          </div>
          <button
            type="submit"
            className="sl-btn sl-btn--primary w-full"
            disabled={!hydrated || room.joining}
          >
            Join room
            <IconArrowRight size={18} />
          </button>
          <p
            id={nameErrorId}
            role="alert"
            className="text-fail -mt-2 min-h-5 text-sm"
          >
            {nameMessage}
          </p>
        </form>
      )}

      {room.status !== "closed" && (
        <ConnectionStatus online={room.online} className="mt-auto self-start" />
      )}
    </main>
  );
}
