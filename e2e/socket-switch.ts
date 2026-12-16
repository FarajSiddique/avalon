import { expect, type Page } from "@playwright/test";
import { STAGE_TIMEOUT } from "./room-helpers";

export function socketSwitch(): void {
  const Real = window.WebSocket;
  const sockets: Array<WebSocket> = [];
  const state = { blocked: false, open: 0, states: 0 };

  const count = (by: number) => {
    state.open += by;
    document.documentElement.dataset.sockets = String(state.open);
  };

  window.addEventListener("test:cut-sockets", () => {
    state.blocked = true;
    sockets.forEach((socket) => socket.close());
  });
  window.addEventListener("test:restore-sockets", () => {
    state.blocked = false;
    window.dispatchEvent(new Event("online"));
  });
  window.WebSocket = class extends Real {
    constructor(url: string | URL, protocols?: string | Array<string>) {
      super(state.blocked ? "ws://127.0.0.1:9/" : url, protocols);
      sockets.push(this);
      this.addEventListener("open", () => count(1));
      this.addEventListener("message", (event) => {
        if (
          typeof event.data === "string" &&
          event.data.startsWith('{"type":"state"')
        ) {
          state.states += 1;
          document.documentElement.dataset.states = String(state.states);
        }
      });
      this.addEventListener("close", (event) => {
        if (event.target === this && this.url.includes("/api/socket/")) {
          count(-1);
        }
      });
    }
  };
}

export async function cut(page: Page): Promise<void> {
  await page.evaluate(() =>
    window.dispatchEvent(new Event("test:cut-sockets")),
  );
}

export async function restore(page: Page): Promise<void> {
  await page.evaluate(() =>
    window.dispatchEvent(new Event("test:restore-sockets")),
  );
}

async function statesHeard(page: Page): Promise<number> {
  return Number(
    (await page.locator("html").getAttribute("data-states")) ?? "0",
  );
}

export async function reconnect(page: Page): Promise<void> {
  await cut(page);
  await expect(page.locator("html")).toHaveAttribute("data-sockets", "0");
  const before = await statesHeard(page);

  await restore(page);
  await expect(page.locator("html")).toHaveAttribute(
    "data-sockets",
    "1",
    STAGE_TIMEOUT,
  );
  await expect
    .poll(() => statesHeard(page), STAGE_TIMEOUT)
    .toBeGreaterThan(before);
}
