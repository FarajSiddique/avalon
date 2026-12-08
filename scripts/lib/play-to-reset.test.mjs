import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { msUntilView } from "./play-to-reset.mjs";

const away = (view) => view.away === true;
const send = (socket, data) =>
  socket.dispatchEvent(new MessageEvent("message", { data }));
const state = (view) => JSON.stringify({ type: "state", view });

describe("msUntilView", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000 });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([19_995, 19_999, 20_000, 20_040])(
    "gives the time a view received at %i ms arrived, not when anyone looked",
    async (at) => {
      const socket = new EventTarget();
      const ms = msUntilView(socket, away, Date.now(), 25_000);

      await vi.advanceTimersByTimeAsync(at);
      send(socket, state({ away: true }));
      await vi.advanceTimersByTimeAsync(1000);

      await expect(ms).resolves.toBe(at);
    },
  );

  it("skips pongs, other frames and views that do not match", async () => {
    const socket = new EventTarget();
    const ms = msUntilView(socket, away, Date.now(), 25_000);

    await vi.advanceTimersByTimeAsync(1000);
    send(socket, "pong");
    send(socket, JSON.stringify({ type: "ack", id: 1, result: { ok: true } }));
    send(socket, state({ away: false }));
    await vi.advanceTimersByTimeAsync(2000);
    send(socket, state({ away: true }));
    await vi.advanceTimersByTimeAsync(4000);
    send(socket, state({ away: true }));

    await expect(ms).resolves.toBe(3000);
  });

  it("gives null when no matching view comes in time", async () => {
    const socket = new EventTarget();
    const ms = msUntilView(socket, away, Date.now(), 25_000);

    send(socket, state({ away: false }));
    await vi.advanceTimersByTimeAsync(25_000);
    send(socket, state({ away: true }));

    await expect(ms).resolves.toBeNull();
  });
});
