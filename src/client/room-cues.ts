import type { RoomView } from "@/shared/views";

export interface RoomCue {
  cue: "reconnected" | "start" | "join" | "all-ready";
  index?: number;
}

export interface RoomCueContext {
  relinked: boolean;
  tookSeat: boolean;
}

function newcomer(before: RoomView, view: RoomView): number {
  const known = new Set(before.players.map((player) => player.id));

  return view.players.findLastIndex((player) => !known.has(player.id));
}

function joinCue(
  before: RoomView | null,
  view: RoomView,
  tookSeat: boolean,
): RoomCue | null {
  if (view.stage !== "lobby") {
    return null;
  }

  if (!before) {
    const seat = view.players.findIndex((player) => player.id === view.you.id);

    return tookSeat ? { cue: "join", index: Math.max(0, seat) } : null;
  }

  if (before.stage !== "lobby") {
    return null;
  }

  const seat = newcomer(before, view);

  return seat >= 0 ? { cue: "join", index: seat } : null;
}

function everyoneReady(before: RoomView | null, view: RoomView): boolean {
  return (
    before?.stage === "lobby" &&
    view.stage === "lobby" &&
    view.you.isHost &&
    before.startBlockers.length > 0 &&
    view.startBlockers.length === 0
  );
}

export function roomCues(
  before: RoomView | null,
  view: RoomView,
  { relinked, tookSeat }: RoomCueContext,
): Array<RoomCue> {
  if (before && relinked) {
    return [{ cue: "reconnected" }];
  }

  const cues: Array<RoomCue> = [];

  if (before?.stage === "lobby" && view.stage === "game") {
    cues.push({ cue: "start" });
  }

  const join = joinCue(before, view, tookSeat);

  if (join) {
    cues.push(join);
  }

  if (everyoneReady(before, view)) {
    cues.push({ cue: "all-ready" });
  }

  return cues;
}
