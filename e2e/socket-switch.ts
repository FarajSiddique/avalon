import { expect, type Page } from "@playwright/test";

export function socketSwitch(): void {
  const Real = window.WebSocket;
  const sockets: Array<WebSocket> = [];
  const blockedSockets: Array<WebSocket> = [];
  const state = { blocked: false, open: 0, failing: 0 };

  const count = (by: number) => {
    state.open += by;
    document.documentElement.dataset.sockets = String(state.open);
  };

  const countFailing = (by: number) => {
    state.failing += by;
    document.documentElement.dataset.failingSockets = String(state.failing);
  };

  window.addEventListener("test:cut-sockets", () => {
    state.blocked = true;
    sockets.forEach((socket) => socket.close());
  });
  window.addEventListener("test:restore-sockets", () => {
    state.blocked = false;
    blockedSockets
      .filter((socket) => socket.readyState === Real.CONNECTING)
      .forEach((socket) => socket.close());
  });
  window.WebSocket = class extends Real {
    constructor(url: string | URL, protocols?: string | Array<string>) {
      const blocked = state.blocked;

      super(blocked ? "ws://127.0.0.1:9/" : url, protocols);
      sockets.push(this);
      this.addEventListener("open", () => count(1));
      this.addEventListener("close", (event) => {
        if (event.target === this && this.url.includes("/api/socket/")) {
          count(-1);
        }
      });

      if (blocked) {
        blockedSockets.push(this);
        countFailing(1);
        this.addEventListener("close", () => countFailing(-1));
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
  await expect(page.locator("html")).toHaveAttribute("data-sockets", "0");
  await page.evaluate(() =>
    window.dispatchEvent(new Event("test:restore-sockets")),
  );
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-failing-sockets",
    /[1-9]/,
  );
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
}
