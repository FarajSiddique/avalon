import { useRef } from "react";
import { useFullscreenKey } from "@/client/use-fullscreen";
import { useWatch } from "@/client/use-watch";
import { useWebGLGate } from "@/client/use-webgl-gate";
import { useAmbience } from "@/client/sound";
import { ConnectionStatus } from "@/components/room/connection-status";
import {
  useStagePlayers,
  useStageSlot,
  useStageStatus,
} from "@/components/stage/stage-context";
import { NoWebGLNotice } from "@/components/ui/no-webgl-notice";
import { closedMessage } from "@/shared/copy";
import type { RoomCode } from "@/shared/views";
import { FullscreenButton } from "./fullscreen-button";
import { StartPanel } from "./start-panel";
import { useWatchPlayers } from "./use-watch-players";
import { WatchGame } from "./watch-game";
import { WatchLobby } from "./watch-lobby";
import { WatchNotice } from "./watch-notice";
import { unavailableTitle, waitingTitle, WAITING_BODY } from "./watch-words";

export function WatchScreen({ code }: { code: RoomCode }) {
  const gate = useWebGLGate();

  if (gate !== "ok") {
    return gate === "none" ? <NoWebGLNotice /> : null;
  }

  return <WatchSession code={code} />;
}

function WatchSession({ code }: { code: RoomCode }) {
  const watch = useWatch(code);
  const stageFailed = useStageStatus() === "failed";
  const focus = useRef<HTMLDivElement>(null);
  const started = watch.status !== "idle";
  const view = watch.status === "watching" ? watch.view : null;
  const lobby = view?.game === null ? view : null;
  const table = view && view.game !== null ? view : null;
  const players = useWatchPlayers(view?.players ?? null, table !== null);

  useFullscreenKey();
  useAmbience(started && !stageFailed);
  useStageSlot(
    stageFailed || table ? null : { mode: "lobby", reveal: "whole", fade: 0 },
    focus,
  );
  useStagePlayers(players);

  if (stageFailed) {
    return <NoWebGLNotice onReload={() => window.location.reload()} />;
  }

  const chrome = (
    <>
      {started &&
      watch.status !== "closed" &&
      !watch.online &&
      (view || watch.screenId) ? (
        <ConnectionStatus
          online={false}
          className="fixed bottom-4 left-4 z-40"
        />
      ) : null}
      {started ? (
        <FullscreenButton className="fixed right-4 bottom-4 z-40" />
      ) : null}
    </>
  );

  if (table) {
    return (
      <WatchGame
        view={table}
        link={watch.link}
        players={players}
        chrome={chrome}
      />
    );
  }

  const tableArea = lobby
    ? "pointer-events-none relative order-last h-[26rem] lg:absolute lg:inset-y-0 lg:right-0 lg:left-[calc(var(--watch-side-w)+3rem)] lg:h-auto"
    : "pointer-events-none fixed inset-0 -z-10";

  return (
    <main
      className="relative z-10 flex min-h-dvh flex-col gap-6 p-4 lg:h-dvh lg:overflow-hidden lg:p-0"
      data-watch-root=""
      data-step={lobby ? "lobby" : undefined}
    >
      <div ref={focus} aria-hidden="true" className={tableArea} />

      {lobby ? <WatchLobby view={lobby} /> : null}

      {!view ? (
        <div className="flex flex-1 items-center justify-center lg:p-12">
          {watch.status === "idle" ? (
            <StartPanel code={code} onStart={watch.start} />
          ) : null}
          {watch.status === "connecting" ? (
            <WatchNotice
              eyebrow="The big screen"
              title="Connecting…"
              code={code}
            />
          ) : null}
          {watch.status === "waiting" && watch.screenId ? (
            <WatchNotice
              eyebrow="Waiting for the host"
              title={waitingTitle(watch.screenId)}
              code={code}
            >
              {WAITING_BODY}
            </WatchNotice>
          ) : null}
          {watch.status === "closed" ? (
            <WatchNotice
              eyebrow="The big screen"
              title={closedMessage(watch.closedReason)}
              code={code}
              home
            />
          ) : null}
          {watch.status === "unavailable" ? (
            <WatchNotice
              eyebrow="The big screen"
              title={unavailableTitle(watch.error?.code ?? null)}
              code={code}
              home
            >
              {watch.error?.message}
            </WatchNotice>
          ) : null}
        </div>
      ) : null}

      {chrome}
    </main>
  );
}
