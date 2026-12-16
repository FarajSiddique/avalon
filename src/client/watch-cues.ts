import type { WatchView } from "@/shared/views";

export interface WatchCue {
  cue: "reconnected" | "start" | "join";
  index?: number;
}

function newcomer(before: WatchView, view: WatchView): number {
  const known = new Set(before.players.map((player) => player.id));

  return view.players.findLastIndex((player) => !known.has(player.id));
}

export function watchCues(
  before: WatchView | null,
  view: WatchView,
  relinked: boolean,
): Array<WatchCue> {
  if (!before) {
    return [];
  }

  if (relinked) {
    return [{ cue: "reconnected" }];
  }

  if (before.game === null && view.game !== null) {
    return [{ cue: "start" }];
  }

  if (before.game !== null || view.game !== null) {
    return [];
  }

  const seat = newcomer(before, view);

  return seat >= 0 ? [{ cue: "join", index: seat }] : [];
}
