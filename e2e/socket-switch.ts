import { expect, type Page } from "@playwright/test";

export function socketSwitch(): void {
  const Real = window.WebSocket;
  const roomSockets: Array<WebSocket> = [];
  const cutSockets = new Set<WebSocket>();
  const blockedSockets = new Set<WebSocket>();
  const state = { blocked: false, open: 0 };

  const count = (by: number) => {
    state.open += by;
    document.documentElement.dataset.sockets = String(state.open);
  };

  const showPending = () => {
    document.documentElement.dataset.cutSockets = String(cutSockets.size);
    document.documentElement.dataset.failingSockets = String(
      blockedSockets.size,
    );
  };

  window.addEventListener("test:cut-sockets", () => {
    state.blocked = true;
    roomSockets
      .filter((socket) => socket.readyState < Real.CLOSED)
      .forEach((socket) => cutSockets.add(socket));
    showPending();
    [...cutSockets]
      .filter((socket) => socket.readyState <= Real.OPEN)
      .forEach((socket) => socket.close());
  });
  window.addEventListener("test:restore-sockets", () => {
    state.blocked = false;
    [...blockedSockets]
      .filter((socket) => socket.readyState === Real.CONNECTING)
      .forEach((socket) => socket.close());
  });
  window.WebSocket = class extends Real {
    constructor(url: string | URL, protocols?: string | Array<string>) {
      const blocked = state.blocked;
      const room = String(url).includes("/api/socket/");

      super(blocked ? "ws://127.0.0.1:9/" : url, protocols);

      if (!room) {
        return;
      }

      let opened = false;

      this.addEventListener("open", () => {
        opened = true;
        count(1);
      });
      this.addEventListener("close", () => {
        if (opened) {
          count(-1);
        }

        cutSockets.delete(this);
        blockedSockets.delete(this);
        showPending();
      });

      if (blocked) {
        blockedSockets.add(this);
        showPending();
      } else {
        roomSockets.push(this);
      }
    }
  };
}

export async function cut(page: Page): Promise<void> {
  await page.evaluate(() =>
    window.dispatchEvent(new Event("test:cut-sockets")),
  );
}

export async function restore(page: Page): Promise<void> {
  const html = page.locator("html");

  await expect(html).toHaveAttribute("data-cut-sockets", "0");
  await page.evaluate(() =>
    window.dispatchEvent(new Event("test:restore-sockets")),
  );
  await expect(html).toHaveAttribute("data-failing-sockets", "0");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
}
