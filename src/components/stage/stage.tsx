import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { useStore } from "zustand";
import { noSnapshot, noop } from "@/client/no-subscription";
import { avatarKey } from "@/shared/avatar";
import type { Mounted, Rect, StageTarget } from "../three/engine";
import type { FlightPath, TablePlayer } from "../three/types";
import {
  IconCheck,
  IconCrown,
  IconMoon,
  IconRing,
} from "@/components/ui/icons";
import {
  useStageStore,
  type StageSlot,
  type StageStore,
  type StageValue,
  useSceneDown,
} from "./stage-context";

export function Stage() {
  const store = useStageStore();
  const slot = useStore(store, (s) => s.slot);
  const pending = useStore(store, (s) => s.pending);
  const mount = useStore(store, (s) => s.mount);

  if (!slot && !pending) {
    return null;
  }

  return <LiveStage key={mount} />;
}

function LiveStage() {
  const store = useStageStore();
  const slot = useStore(store, (s) => s.slot);
  const pending = useStore(store, (s) => s.pending);
  const flight = useStore(store, (s) => s.flight);
  const players = useStore(store, (s) => s.players);
  const tagLayer = useStore(store, (s) => s.tagLayer);
  const down = useSceneDown();
  const overlay = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement | null>(null);
  const mounted = useRef<Mounted | null>(null);
  const [height, setHeight] = useState<number | null>(null);
  const lastPath = useRef<string | null>(null);
  const flow = useRef(false);
  const inFlow = useCallback((): boolean => {
    const now = window.location.pathname;

    if (lastPath.current === null) {
      lastPath.current = now;
    } else if (now !== lastPath.current) {
      flow.current = store.getState().isNextInFlow(lastPath.current, now);
      lastPath.current = now;
    }

    return flow.current;
  }, [store]);
  const lastAim = useRef<{ mode: string; path: string } | null>(null);
  const push = useCallback(
    (
      slotNow: StageSlot | null,
      pendingNow: FlightPath | null,
      flightNow: FlightPath | null,
    ) => {
      const target = measure(
        canvas.current,
        slotNow,
        pendingNow,
        flightNow,
        inFlow,
      );

      if (!target) {
        return;
      }

      const bottom = target.focus ? target.focus.y + target.focus.h : 0;
      const path = window.location.pathname;
      const before = lastAim.current;
      const stepped =
        before !== null && before.path === path && before.mode !== target.mode;

      lastAim.current = { mode: target.mode, path };
      setHeight(bottom > window.innerHeight ? bottom : null);
      mounted.current?.setTarget(stepped ? { ...target, move: true } : target);
    },
    [inFlow],
  );

  const host = useCallback(
    (el: HTMLDivElement | null) => {
      canvas.current = el;

      if (!el || import.meta.env.SSR) {
        return;
      }

      const first = store.getState();
      const { setStatus, setPhase, picker } = first;
      const blend = first.pending
        ? 0
        : first.slot && first.slot.mode !== "hero"
          ? 1
          : 0;
      let cancelled = false;
      let unfollow = noop;
      let stall = 0;

      const fail = () => {
        if (!cancelled) {
          setStatus(store.getState().reloading ? "stalled" : "failed");
        }
      };

      setStatus("loading");
      void import("../three/engine")
        .then(({ mountStarTable }) =>
          mountStarTable(el, {
            interactive: true,
            backdrop: true,
            players: store.getState().players,
            overlay: overlay.current,
            stage: {
              blend,
              onPhase: (phase) => {
                if (!cancelled) {
                  setPhase(phase);
                }
              },
            },
            onLost: () => {
              if (cancelled) {
                return;
              }

              setStatus("lost");
              window.clearTimeout(stall);
              stall = window.setTimeout(() => {
                if (!cancelled) {
                  setStatus((status) =>
                    status === "lost" ? "stalled" : status,
                  );
                }
              }, RESTORE_WAIT_MS);
            },
            onRestored: () => {
              window.clearTimeout(stall);

              if (!cancelled) {
                setStatus("running");
              }
            },
          }),
        )
        .then((controls) => {
          if (cancelled) {
            controls?.stop();

            return;
          }

          if (!controls) {
            fail();

            return;
          }

          const now = store.getState();

          mounted.current = controls;
          controls.setPlayers(now.players);
          controls.setPlay(now.play);
          controls.setTagLayer(now.tagLayer);
          picker.current = (clientX, clientY) =>
            controls.pickAt(clientX, clientY);
          push(now.slot, now.pending, now.flight);
          unfollow = followScreens(store, controls, now, inFlow);
          setStatus((status) =>
            status === "lost" || status === "stalled" ? status : "running",
          );
        })
        .catch(fail);

      return () => {
        cancelled = true;
        window.clearTimeout(stall);
        unfollow();
        mounted.current?.stop();
        mounted.current = null;
        canvas.current = null;
        picker.current = null;
        setStatus((status) => (status === "failed" ? status : "idle"));
        setPhase(null);
      };
    },
    [store, push, inFlow],
  );

  const aim = useCallback(() => {
    const reaim = () => push(slot, pending, flight);
    const focusEl = slot?.focus.current;
    const observer = new ResizeObserver(reaim);

    if (focusEl) {
      observer.observe(focusEl);
    }

    observer.observe(document.documentElement);
    window.addEventListener("resize", reaim);
    let frames = 0;
    let raf = 0;

    const settle = () => {
      reaim();

      if (++frames < 40) {
        raf = requestAnimationFrame(settle);
      }
    };

    raf = requestAnimationFrame(settle);
    void document.fonts?.ready.then(reaim);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", reaim);
      cancelAnimationFrame(raf);
    };
  }, [slot, pending, flight, push]);

  useSyncExternalStore(aim, noSnapshot, noSnapshot);

  return (
    <div
      className="sl-backstage"
      style={height ? { height: `${height}px` } : undefined}
      aria-hidden="true"
    >
      <div
        ref={host}
        data-stage-host=""
        data-scene-down={down ? "" : undefined}
        className="sl-backstage__canvas"
      />
      <div ref={overlay} className="sl-backstage__tags">
        {tagLayer
          ? null
          : players.map((player) => (
              <NameTag key={player.id} player={player} />
            ))}
      </div>
    </div>
  );
}

const RESTORE_WAIT_MS = 3000;

function measure(
  el: HTMLElement | null,
  slot: StageSlot | null,
  pending: FlightPath | null,
  path: FlightPath | null,
  inFlow: () => boolean,
): StageTarget | null {
  if (!el) {
    return null;
  }

  const mode = pending ? "lobby" : (slot?.mode ?? "hero");
  const box = el.getBoundingClientRect();
  const live = slot && slot.mode === mode ? slot : null;
  const focusEl = live?.focus.current;
  let focus: Rect | null = null;

  if (focusEl) {
    const r = focusEl.getBoundingClientRect();

    focus = {
      x: r.left - box.left,
      y: r.top - box.top,
      w: r.width,
      h: r.height,
    };
  }

  return {
    mode,
    path: pending ?? path ?? undefined,
    focus,
    reveal: live?.reveal === "focus" ? focus : null,
    fade: live && focus ? focus.h * live.fade : 0,
    animate: true,
    move: inFlow(),
    shot: live?.shot,
  };
}

function followScreens(
  store: StageStore,
  controls: Mounted,
  start: StageValue,
  inFlow: () => boolean,
): () => void {
  let { players, play, tagLayer } = start;
  let queued = false;
  let live = true;

  const flush = () => {
    queued = false;

    if (!live) {
      return;
    }

    const now = store.getState();

    if (now.players !== players) {
      players = now.players;
      controls.setPlayers(players);
    }

    if (now.play !== play) {
      play = now.play;
      controls.setPlay(play, inFlow());
    }

    if (now.tagLayer !== tagLayer) {
      tagLayer = now.tagLayer;
      controls.setTagLayer(tagLayer);
    }
  };

  const unsubscribe = store.subscribe(() => {
    if (!queued) {
      queued = true;
      queueMicrotask(flush);
    }
  });

  return () => {
    live = false;
    unsubscribe();
  };
}

function NameTag({ player }: { player: TablePlayer }) {
  const icon = !player.connected ? (
    <IconMoon size={13} className="text-ink-muted shrink-0" />
  ) : player.isHost ? null : player.ready ? (
    <IconCheck size={13} className="text-success shrink-0" />
  ) : (
    <IconRing size={13} className="text-warning shrink-0" />
  );

  return (
    <div
      data-tag={player.id}
      data-look={avatarKey(player.avatar)}
      className="sl-name-tag absolute top-0 left-0 opacity-0"
    >
      {icon}
      <span className="min-w-0 truncate">{player.name}</span>
      {player.isHost ? (
        <IconCrown size={13} className="text-accent shrink-0" />
      ) : null}
      {player.isYou ? <span className="sl-name-tag__you">You</span> : null}
    </div>
  );
}
