import type { Page } from "@playwright/test";

declare global {
  interface Window {
    openAvalonRoomSocket(code: string): WebSocket;
  }
}

export async function installRoomSocket(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.openAvalonRoomSocket = (code: string) => {
      const url = new URL(`/api/socket/${code}`, window.location.href);

      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";

      return new WebSocket(url);
    };
  });
}
