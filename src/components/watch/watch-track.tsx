import { MAX_REJECTIONS, QUESTS_TO_WIN } from "@/shared/constants";
import type { QuestView } from "@/shared/views";
import {
  IconCheck,
  IconCross,
  IconDagger,
  IconShield,
} from "@/components/ui/icons";

const STATUS_LABEL: Record<QuestView["status"], string> = {
  upcoming: "To come",
  current: "Now",
  success: "Success",
  fail: "Failed",
};

const STATUS_TONE: Record<QuestView["status"], string> = {
  upcoming: "text-ink-muted",
  current: "text-accent",
  success: "text-success",
  fail: "text-fail",
};

export interface TrackState {
  quests: ReadonlyArray<QuestView>;
  score: { good: number; evil: number };
  rejections: number;
}

export function WatchTrack({
  track,
  settled,
}: {
  track: TrackState;
  settled?: number;
}) {
  const pips = Array.from({ length: MAX_REJECTIONS }, (_, index) => index);

  return (
    <section
      aria-label="Quests and score"
      className="sl-watch-track flex flex-col gap-5"
      data-watch-track=""
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p
          className="sl-watch-label text-good flex items-center gap-2"
          data-score=""
        >
          <IconShield className="sl-watch-icon" />
          Good
          <span className="sl-watch-count">{track.score.good}</span>
          <span className="text-evil ml-4 flex items-center gap-2">
            <IconDagger className="sl-watch-icon" />
            Evil
            <span className="sl-watch-count">{track.score.evil}</span>
          </span>
        </p>
        <p className="sl-watch-label text-ink-muted">
          First to {QUESTS_TO_WIN}
        </p>
      </div>
      <ol className="grid grid-cols-5 gap-2" aria-label="Quest track">
        {track.quests.map((quest, index) => (
          <li
            key={index}
            className="flex flex-col items-center gap-1.5 text-center"
            aria-current={quest.status === "current" ? "step" : undefined}
          >
            <span
              className={`sl-moon ${settled === index ? "sl-moon--settle sl-seq" : ""}`}
              data-status={quest.status}
            >
              <span aria-hidden="true">{quest.teamSize}</span>
              {quest.status === "success" ? (
                <span className="sl-moon__badge sl-seq">
                  <IconCheck />
                </span>
              ) : null}
              {quest.status === "fail" ? (
                <span className="sl-moon__badge sl-seq">
                  <IconCross />
                </span>
              ) : null}
            </span>
            <span className="sl-watch-label text-ink">
              Quest {index + 1}
              <span className="sr-only">, {quest.teamSize} players.</span>
            </span>
            <span
              className={`sl-watch-label font-extrabold ${STATUS_TONE[quest.status]}`}
            >
              {STATUS_LABEL[quest.status]}
            </span>
            {quest.failsRequired === 2 ? (
              <span className="sl-watch-label text-warning">
                2 fails needed
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      <div className="border-line flex items-center justify-between gap-4 border-t border-dashed pt-4">
        <p className="sl-watch-label" data-rejections="">
          Rejected {track.rejections} of {MAX_REJECTIONS}
        </p>
        <span className="flex items-center gap-2" aria-hidden="true">
          {pips.map((pip) => (
            <span
              key={pip}
              className="sl-pip sl-seq"
              data-on={pip < track.rejections}
            />
          ))}
        </span>
      </div>
    </section>
  );
}
