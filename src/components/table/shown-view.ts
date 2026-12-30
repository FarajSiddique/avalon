import type { GameView } from "@/shared/views";
import type { Before, Reveal } from "./use-table-reveal";

export function viewAt(view: GameView, before: Before | null): GameView {
  return before
    ? {
        ...view,
        phase: before.phase,
        quests: before.quests,
        questIndex: before.questIndex,
      }
    : view;
}

export function shownView(view: GameView, reveal: Reveal | null): GameView {
  switch (reveal?.kind) {
    case "vote":
    case "quest":
      return viewAt(view, reveal.before);
    case "answer":
    case "lady":
      return viewAt(view, reveal.after);
    case "ending":
    case undefined:
      return view;
  }
}
