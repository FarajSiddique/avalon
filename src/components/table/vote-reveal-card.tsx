import { MAX_REJECTIONS } from "@/shared/constants";
import type { GameView, Vote } from "@/shared/views";
import { IconApprove, IconReject } from "@/components/ui/icons";
import { joinNames, numberWord, playerNames } from "@/components/lobby/names";
import { nameFor } from "./game-words";
import type { VoteReveal } from "./use-table-reveal";
import { tallyOf } from "./vote-history";

/**
 * Rejected: "The crown passes to Mira. Rejected 2 of 5." The fifth
 * rejection ends the game instead, and the crown passes to nobody. Read
 * from `after`, so a card with newer votes behind it does not tell them.
 */
function rejectedLine(
  view: GameView,
  after: Pick<GameView, "leaderId" | "rejections">,
): string {
  if (after.rejections >= MAX_REJECTIONS) {
    const count = numberWord(MAX_REJECTIONS);

    return `${count.charAt(0).toUpperCase()}${count.slice(1)} teams rejected in a row.`;
  }

  return `The crown passes to ${nameFor(view, after.leaderId)}. Rejected ${after.rejections} of ${MAX_REJECTIONS}.`;
}

/**
 * The vote reveal, over the step that has already begun: the team, then
 * every vote by name with an icon and a word once they turn, then the
 * tally. It stays until Continue. Everything here is public: the votes
 * came with the view only once all were in.
 */
export function VoteRevealCard({
  view,
  reveal,
}: {
  view: GameView;
  reveal: VoteReveal;
}) {
  const { record, turned, tallied } = reveal;
  const tally = tallyOf(record);
  const by = (vote: Vote) =>
    joinNames(
      playerNames(
        view,
        view.players
          .filter((p) => record.votes[p.id] === vote)
          .map((p) => p.id),
      ),
    ) || "nobody";

  return (
    <div
      data-vote-reveal={record.approved ? "approved" : "rejected"}
      data-motion={reveal.moving ? "running" : "still"}
    >
      <h2 className="font-display text-xl leading-tight font-medium">
        The vote on {joinNames(playerNames(view, record.team))}
      </h2>
      {turned ? (
        <ul
          className="mt-1 flex flex-col gap-0.5 text-base leading-snug"
          aria-label="The votes"
        >
          <li className="flex items-start gap-1.5">
            <IconApprove size={18} className="text-success mt-0.5 flex-none" />
            <span>
              <strong>Approve:</strong> {by("approve")}
            </span>
          </li>
          <li className="flex items-start gap-1.5">
            <IconReject size={18} className="text-fail mt-0.5 flex-none" />
            <span>
              <strong>Reject:</strong> {by("reject")}
            </span>
          </li>
        </ul>
      ) : (
        <p className="text-ink-muted mt-1 text-base leading-snug">
          The votes turn over together.
        </p>
      )}
      {tallied ? (
        <div
          className="sl-rise sl-seq mt-2"
          role="status"
          aria-live="polite"
          data-tally=""
        >
          <p
            className={`font-display flex items-center gap-2 text-[1.625rem] leading-tight font-medium ${record.approved ? "text-success" : "text-fail"}`}
          >
            {record.approved ? (
              <IconApprove size={28} />
            ) : (
              <IconReject size={28} />
            )}
            <span className="text-ink">{tally.text}.</span>
          </p>
          <p className="mt-0.5 text-base leading-snug">
            {record.approved
              ? "The team goes on the quest."
              : rejectedLine(view, reveal.after)}
            {!record.approved &&
            reveal.after.rejections === MAX_REJECTIONS - 1 ? (
              <strong className="mt-0.5 block font-extrabold">
                One more rejection and Evil wins.
              </strong>
            ) : null}
          </p>
        </div>
      ) : null}
    </div>
  );
}
