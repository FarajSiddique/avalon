import { MAX_REJECTIONS } from "@/shared/constants";
import { listNames } from "@/shared/copy";
import type { Vote } from "@/shared/views";
import { IconApprove, IconHourglass, IconReject } from "@/components/ui/icons";
import { tallyOf } from "@/components/table/vote-history";
import type { WatchVoteReveal as VoteReveal } from "./use-watch-reveal";
import { nameOf, rejectedLine, type Seated } from "./watch-game-words";

export function WatchVoteReveal({
  seated,
  reveal,
}: {
  seated: Seated;
  reveal: VoteReveal;
}) {
  const { record, turned, tallied, timedOut } = reveal;
  const tally = tallyOf(record);
  const voters = (vote: Vote) =>
    seated.players.filter((p) => record.votes[p.id] === vote);

  return (
    <div
      className="flex flex-col gap-4"
      data-vote-reveal={record.approved ? "approved" : "rejected"}
      data-motion={reveal.moving ? "running" : "still"}
    >
      <h2 className="sl-watch-count">
        The vote on {listNames(record.team.map((id) => nameOf(seated, id)))}
      </h2>
      {turned ? (
        <ul className="flex flex-col gap-2" aria-label="The votes">
          {(["approve", "reject"] as const).map((vote) => {
            const Shape = vote === "approve" ? IconApprove : IconReject;
            const names = voters(vote);

            return (
              <li
                key={vote}
                className="sl-watch-line flex items-start gap-3"
                data-votes={vote}
              >
                <Shape
                  className={`sl-watch-icon mt-1 ${vote === "approve" ? "text-success" : "text-fail"}`}
                />
                <span>
                  <strong>{vote === "approve" ? "Approve" : "Reject"}:</strong>{" "}
                  {names.length === 0
                    ? "nobody"
                    : names.map((p, i) => (
                        <span key={p.id}>
                          {i === 0
                            ? ""
                            : i === names.length - 1
                              ? " and "
                              : ", "}
                          {p.name}
                          {timedOut.includes(p.id) ? (
                            <span className="text-warning inline-flex items-center gap-1 font-bold">
                              {" "}
                              <IconHourglass className="sl-watch-icon" />
                              timed out
                            </span>
                          ) : null}
                        </span>
                      ))}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="sl-watch-line text-ink-muted">
          The votes turn over together.
        </p>
      )}
      {tallied ? (
        <div
          className="sl-rise sl-seq"
          role="status"
          aria-live="polite"
          data-tally=""
        >
          <p
            className={`sl-watch-head flex items-center gap-3 ${record.approved ? "text-success" : "text-fail"}`}
          >
            {record.approved ? (
              <IconApprove className="sl-watch-icon" />
            ) : (
              <IconReject className="sl-watch-icon" />
            )}
            <span className="text-ink">{tally.text}.</span>
          </p>
          <p className="sl-watch-line mt-2">
            {record.approved
              ? "The team goes on the quest."
              : rejectedLine(seated, reveal.after)}
          </p>
          {!record.approved &&
          reveal.after.rejections === MAX_REJECTIONS - 1 ? (
            <p className="sl-watch-line mt-1 font-extrabold">
              One more rejection and Evil wins.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
