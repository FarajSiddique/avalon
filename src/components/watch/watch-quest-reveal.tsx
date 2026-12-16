import { listNames } from "@/shared/copy";
import { IconCrackedMoon, IconStar, IconSun } from "@/components/ui/icons";
import { CARD, failLine } from "@/components/table/quest-cards";
import type { WatchQuestReveal as QuestReveal } from "./use-watch-reveal";
import { nameOf, type Seated } from "./watch-game-words";

export function WatchQuestReveal({
  seated,
  reveal,
}: {
  seated: Seated;
  reveal: QuestReveal;
}) {
  const { quest, cards, shown, settled, scored } = reveal;
  const failed = quest.status === "fail";
  const score = scored ? reveal.after.score : reveal.before.score;

  return (
    <div
      className="flex flex-col gap-4"
      data-quest-reveal={failed ? "fail" : "success"}
      data-motion={reveal.moving ? "running" : "still"}
    >
      <h2 className="sl-watch-count">
        Quest {reveal.index + 1} on{" "}
        {listNames((quest.team ?? []).map((id) => nameOf(seated, id)))}
      </h2>
      <ul
        className="sl-watch-cards flex flex-wrap gap-3"
        aria-label="The quest cards, shuffled"
      >
        {cards.map((card, index) => {
          const face = CARD[card];
          const up = index < shown;

          return (
            <li
              key={index}
              className={`sl-card-chip ${up ? face.className : ""}`}
              data-face={up ? "up" : "down"}
            >
              {up ? (
                <>
                  <span className="text-[var(--choice)]">
                    <face.icon className="sl-watch-icon" />
                  </span>
                  {face.label}
                </>
              ) : (
                <>
                  <IconStar className="sl-watch-icon" />
                  Face down
                </>
              )}
            </li>
          );
        })}
      </ul>
      {settled ? (
        <div
          className="sl-rise sl-seq"
          role="status"
          aria-live="polite"
          data-outcome=""
        >
          <p
            className={`sl-watch-head flex items-center gap-3 ${failed ? "text-fail" : "text-success"}`}
          >
            {failed ? (
              <IconCrackedMoon className="sl-watch-icon" />
            ) : (
              <IconSun className="sl-watch-icon" />
            )}
            <span className="text-ink">
              {failed ? "Quest failed." : "Quest succeeded."}
            </span>
          </p>
          <p className="sl-watch-line mt-2">{failLine(quest.failCount ?? 0)}</p>
          <p className="sl-watch-line mt-1 font-bold" data-score="">
            Good {score.good}, Evil {score.evil}
          </p>
        </div>
      ) : (
        <p className="sl-watch-line text-ink-muted">The cards turn over</p>
      )}
    </div>
  );
}
