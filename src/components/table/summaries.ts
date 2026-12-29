import { MAX_REJECTIONS } from "@/shared/constants";
import type { GameView, ProposalRecord } from "@/shared/views";
import { tallyOf } from "./vote-history";

export function questsSummary(
  view: Pick<GameView, "score" | "rejections">,
): string {
  return `Good ${view.score.good}, Evil ${view.score.evil} · ${view.rejections} of ${MAX_REJECTIONS} rejected`;
}

export function historySummary(
  proposals: ReadonlyArray<ProposalRecord>,
): string {
  const last = proposals.at(-1);

  if (!last) {
    return "No votes yet";
  }

  const text = tallyOf(last).text;

  return `Last: ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}
