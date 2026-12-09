import { useSyncExternalStore } from "react";
import { noSnapshot, noSubscription } from "./no-subscription";

export interface TurnDeadline {
  endsAt: number;
  serverNow: number;
}

const TICK_MS = 250;

const offsets = new WeakMap<TurnDeadline, number>();

export function serverOffset(turn: TurnDeadline): number {
  const known = offsets.get(turn);

  if (known !== undefined) {
    return known;
  }

  const offset = turn.serverNow - Date.now();

  offsets.set(turn, offset);

  return offset;
}

export function remainingMs(turn: TurnDeadline, now: number): number {
  return Math.max(0, turn.endsAt - (now + serverOffset(turn)));
}

function tick(onChange: () => void): () => void {
  const timer = setInterval(onChange, TICK_MS);

  return () => clearInterval(timer);
}

function tickNow(): number {
  return Math.floor(Date.now() / TICK_MS) * TICK_MS;
}

export function useTurnClock(turn: TurnDeadline | null): number | null {
  if (turn) {
    serverOffset(turn);
  }

  const now = useSyncExternalStore(
    turn ? tick : noSubscription,
    turn ? tickNow : noSnapshot,
    noSnapshot,
  );

  return turn && now !== null ? remainingMs(turn, now) : null;
}
