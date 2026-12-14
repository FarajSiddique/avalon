import {
  createContext,
  useCallback,
  useContext,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  type RefObject,
} from "react";
import { useStore } from "zustand";
import { noSnapshot, noop } from "@/client/no-subscription";
import type { StoreApi } from "zustand/vanilla";
import { createDevStore } from "@/client/dev-store";
import type { StageMode, StagePhase } from "../three/engine";
import type { FlightPath, TablePlay, TablePlayer } from "../three/types";

export interface StageSlot {
  mode: StageMode;
  focus: RefObject<HTMLElement | null>;
  reveal: "focus" | "whole";
  fade: number;
  shot?: "portrait";
}

export type StageStatus =
  "idle" | "loading" | "running" | "lost" | "stalled" | "failed";

export function sceneDown(status: StageStatus): boolean {
  return status === "lost" || status === "stalled" || status === "failed";
}

type Picker = (clientX: number, clientY: number) => string | null;

export interface StageValue {
  slot: StageSlot | null;
  players: ReadonlyArray<TablePlayer>;
  pending: FlightPath | null;
  flight: FlightPath | null;
  leaving: boolean;
  status: StageStatus;
  mount: number;
  reloading: boolean;
  reloadTable: () => void;
  phase: StagePhase | null;
  setSlot: (update: (slot: StageSlot | null) => StageSlot | null) => void;
  setPlayers: (players: ReadonlyArray<TablePlayer>) => void;
  depart: (path: FlightPath) => void;
  setStatus: Dispatch<SetStateAction<StageStatus>>;
  setPhase: (phase: StagePhase | null) => void;
  play: TablePlay | null;
  setPlay: (play: TablePlay | null) => void;
  tagLayer: HTMLElement | null;
  setTagLayer: (el: HTMLElement | null) => void;
  picker: RefObject<Picker | null>;
  isNextInFlow: IsNextInFlow;
}

export type IsNextInFlow = (from: string, to: string) => boolean;

const neverInFlow: IsNextInFlow = () => false;

export type StageStore = StoreApi<StageValue>;

function createStageStore(isNextInFlow: IsNextInFlow): StageStore {
  return createDevStore<StageValue>("stage", (set) => ({
    isNextInFlow,
    slot: null,
    players: [],
    pending: null,
    flight: null,
    leaving: false,
    status: "idle",
    mount: 0,
    reloading: false,
    reloadTable: () => set((s) => ({ mount: s.mount + 1, reloading: true })),
    phase: null,
    play: null,
    tagLayer: null,
    picker: { current: null },
    setSlot: (update) =>
      set((s) => {
        const slot = update(s.slot);

        if (slot === s.slot) {
          return s;
        }

        if (slot?.mode === "lobby" && s.pending) {
          return { slot, pending: null, leaving: false };
        }

        if (slot?.mode === "hero" && !s.pending) {
          return { slot, flight: null };
        }

        return { slot };
      }),
    setPlayers: (players) =>
      set((s) => (players === s.players ? s : { players })),
    depart: (path) => set({ pending: path, flight: path, leaving: true }),
    setStatus: (next) =>
      set((s) => {
        const status = typeof next === "function" ? next(s.status) : next;

        if (status === s.status) {
          return s;
        }

        return status === "running" ? { status, reloading: false } : { status };
      }),
    setPhase: (phase) => set((s) => (phase === s.phase ? s : { phase })),
    setPlay: (play) => set((s) => (play === s.play ? s : { play })),
    setTagLayer: (tagLayer) =>
      set((s) => (tagLayer === s.tagLayer ? s : { tagLayer })),
  }));
}

const StageContext = createContext<StageStore | null>(null);

export function StageProvider({
  children,
  isNextInFlow = neverInFlow,
}: {
  children: ReactNode;
  isNextInFlow?: IsNextInFlow;
}) {
  const [store] = useState(() => createStageStore(isNextInFlow));

  return (
    <StageContext.Provider value={store}>{children}</StageContext.Provider>
  );
}

export function useStageStore(): StageStore {
  const store = useContext(StageContext);

  if (!store) {
    throw new Error("useStage needs a StageProvider");
  }

  return store;
}

export function useStage(): StageValue {
  return useStore(useStageStore());
}

export function useStageStatus(): StageStatus {
  return useStore(useStageStore(), (s) => s.status);
}

export function useSceneDown(): boolean {
  return useStore(useStageStore(), (s) => sceneDown(s.status));
}

export function useStageSlot(
  options: Omit<StageSlot, "focus"> | null,
  focus: RefObject<HTMLElement | null>,
): void {
  const store = useStageStore();
  const mode = options?.mode;
  const reveal = options?.reveal;
  const fade = options?.fade;
  const shot = options?.shot;

  const hold = useCallback(() => {
    if (!mode || !reveal || fade === undefined) {
      return noop;
    }

    const { setSlot } = store.getState();
    const slot: StageSlot = shot
      ? { mode, reveal, fade, focus, shot }
      : { mode, reveal, fade, focus };

    setSlot(() => slot);

    return () => setSlot((current) => (current === slot ? null : current));
  }, [mode, reveal, fade, shot, focus, store]);

  useSyncExternalStore(hold, noSnapshot, noSnapshot);
}

export function useStagePlay(play: TablePlay | null): void {
  const store = useStageStore();
  const hold = useCallback(() => {
    store.getState().setPlay(play);

    return () => {
      const now = store.getState();

      if (now.play === play) {
        now.setPlay(null);
      }
    };
  }, [play, store]);

  useSyncExternalStore(hold, noSnapshot, noSnapshot);
}

export function useTagLayer(layer: RefObject<HTMLElement | null>): void {
  const store = useStageStore();
  const hold = useCallback(() => {
    const { setTagLayer } = store.getState();

    setTagLayer(layer.current);

    return () => setTagLayer(null);
  }, [layer, store]);

  useSyncExternalStore(hold, noSnapshot, noSnapshot);
}

export function usePickAt(): (
  clientX: number,
  clientY: number,
) => string | null {
  const store = useStageStore();

  return useCallback(
    (clientX: number, clientY: number) =>
      store.getState().picker.current?.(clientX, clientY) ?? null,
    [store],
  );
}

export function useStagePlayers(players: ReadonlyArray<TablePlayer>): void {
  const store = useStageStore();
  const hold = useCallback(() => {
    store.getState().setPlayers(players);

    return () => {
      const now = store.getState();

      if (now.players === players) {
        now.setPlayers([]);
      }
    };
  }, [players, store]);

  useSyncExternalStore(hold, noSnapshot, noSnapshot);
}
