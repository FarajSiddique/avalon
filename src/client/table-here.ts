import { useSyncExternalStore } from "react";
import type { StoreApi } from "zustand/vanilla";
import type { RoomView } from "@/shared/views";
import { createDevStore } from "./dev-store";
import { TABLE_HERE_KEY } from "./storage-keys";

export interface TableHere {
  on: boolean;
}

function readStored(): boolean {
  try {
    return window.localStorage.getItem(TABLE_HERE_KEY) === "on";
  } catch {
    return false;
  }
}

function writeStored(on: boolean): void {
  try {
    if (on) {
      window.localStorage.setItem(TABLE_HERE_KEY, "on");
    } else {
      window.localStorage.removeItem(TABLE_HERE_KEY);
    }
  } catch {}
}

export interface TableHereStore {
  read: () => boolean;
  set: (on: boolean) => void;
  subscribe: (change: () => void) => () => void;
}

export function createTableHereStore(): TableHereStore {
  let store: StoreApi<TableHere> | null = null;

  const live = (): StoreApi<TableHere> => {
    store ??= createDevStore<TableHere>("table-here", () => ({
      on: readStored(),
    }));

    return store;
  };

  return {
    read: () => live().getState().on,
    set: (on) => {
      writeStored(on);
      live().setState({ on });
    },
    subscribe: (change) => live().subscribe(change),
  };
}

const tableHere = createTableHereStore();

export const readTableHere = tableHere.read;

export const setTableHere = tableHere.set;

const serverSnapshot = (): boolean => false;

export function useTableHere(): boolean {
  return useSyncExternalStore(
    tableHere.subscribe,
    tableHere.read,
    serverSnapshot,
  );
}

export function isController(view: RoomView, here: boolean): boolean {
  return view.stage === "game" && view.bigScreen && !here;
}
