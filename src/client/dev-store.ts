import { devtools } from "zustand/middleware";
import { createStore, type StateCreator, type StoreApi } from "zustand/vanilla";

export type DevState = object | string | number | boolean | null;

export interface DevStoreEntry {
  getState: () => DevState;
  history: Array<{ at: number; state: DevState }>;
}

declare global {
  interface Window {
    __AVALON_STORES__?: Record<string, DevStoreEntry>;
  }
}

const HISTORY_LIMIT = 100;

export function createDevStore<T extends DevState>(
  name: string,
  initializer: StateCreator<T, [["zustand/devtools", never]]>,
): StoreApi<T> {
  const store = createStore<T>()(
    devtools(initializer, { name, enabled: import.meta.env.DEV }),
  );

  if (import.meta.env.DEV && typeof window !== "undefined") {
    register(name, store);
  }

  return store;
}

function register<T extends DevState>(name: string, store: StoreApi<T>): void {
  const entry: DevStoreEntry = {
    getState: store.getState,
    history: [{ at: Date.now(), state: store.getState() }],
  };
  const { subscribe } = store;
  let listed = false;

  const list = () => {
    if (listed) {
      return;
    }

    listed = true;
    window.__AVALON_STORES__ ??= {};
    window.__AVALON_STORES__[name] = entry;
  };

  subscribe((state) => {
    list();
    entry.history.push({ at: Date.now(), state });

    if (entry.history.length > HISTORY_LIMIT) {
      entry.history.shift();
    }
  });

  store.subscribe = (listener) => {
    list();

    return subscribe(listener);
  };
}
