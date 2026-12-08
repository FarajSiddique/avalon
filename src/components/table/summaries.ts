import { MAX_REJECTIONS } from "@/shared/constants";
import type { GameView, ProposalRecord } from "@/shared/views";
import { tallyOf } from "./vote-history";

export function questsSummary(
  view: Pick<GameView, "score" | "questIndex" | "quests" | "rejections">,
): string {
  const quest = view.quests[view.questIndex];
  const parts = [`Good ${view.score.good}, Evil ${view.score.evil}`];

  if (quest?.status === "current") {
    const fails =
      quest.failsRequired > 1 ? `, ${quest.failsRequired} Fails to fail` : "";

    parts.push(`Quest ${view.questIndex + 1} needs ${quest.teamSize}${fails}`);
  }

  parts.push(`${view.rejections} of ${MAX_REJECTIONS} rejected`);

  return parts.join(" · ");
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
