// Test branch for #91: one 3c screen file changed. Not for merge.
import type { GameView } from "@/shared/views";
import { IconCrackedMoon, IconStar, IconSun } from "@/components/ui/icons";
import { joinNames, playerNames } from "@/components/lobby/names";
import { CARD, failLine } from "./quest-cards";
import type { QuestReveal } from "./use-table-reveal";

/**
 * The quest reveal, over the step that has already begun: the team, the
 * cards face down in their shuffled order, turning one at a time, then the
 * outcome and the new score. The words come with the moon, never before
 * the cards turn. It stays until Continue. Everything here is public: the
 * room sent only the Fail count.
 */
export function QuestRevealCard({
  view,
  reveal,
}: {
  view: GameView;
  reveal: QuestReveal;
}) {
  const { quest, cards, shown, settled, scored } = reveal;
  const failed = quest.status === "fail";
  const score = scored ? reveal.after.score : reveal.before.score;

  return (
    <div
      data-quest-reveal={failed ? "fail" : "success"}
      data-motion={reveal.moving ? "running" : "still"}
    >
      <h2 className="font-display text-xl leading-tight font-medium">
        Quest {reveal.index + 1} on{" "}
        {joinNames(playerNames(view, quest.team ?? []))}
      </h2>
      <ul
        className="mt-2 flex flex-wrap gap-1.5"
        aria-label="The quest cards, shuffled"
      >
        {cards.map((card, index) => {
          const face = CARD[card];
          const up = index < shown;

          return (
            <li
              // The cards never move: a card is its place in the row.
              key={index}
              className={`sl-card-chip ${up ? face.className : ""}`}
              data-face={up ? "up" : "down"}
            >
              {up ? (
                <>
                  <span className="text-[var(--choice)]">
                    <face.icon size={16} />
                  </span>
                  {face.label}
                </>
              ) : (
                <>
                  <IconStar size={14} />
                  Face down
                </>
              )}
            </li>
          );
        })}
      </ul>
      {settled ? (
        <div
          className="sl-rise sl-seq mt-2"
          role="status"
          aria-live="polite"
          data-outcome=""
        >
          <p
            className={`font-display flex items-center gap-2 text-[1.625rem] leading-tight font-medium ${failed ? "text-fail" : "text-success"}`}
          >
            {failed ? <IconCrackedMoon size={28} /> : <IconSun size={28} />}
            <span className="text-ink">
              {failed ? "Quest failed." : "Quest succeeded."}
            </span>
          </p>
          <p className="mt-0.5 text-base leading-snug">
            {failLine(quest.failCount ?? 0)}
          </p>
          <p className="mt-0.5 text-base leading-snug font-bold" data-score="">
            Good {score.good}, Evil {score.evil}
          </p>
        </div>
      ) : (
        <p className="text-ink-muted mt-2 text-base leading-snug">
          The cards turn over
        </p>
      )}
    </div>
  );
}
