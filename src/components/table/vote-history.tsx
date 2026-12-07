import { useId, useState } from "react";
import type { GameView, ProposalRecord } from "@/shared/views";
import {
  IconApprove,
  IconChevronDown,
  IconReject,
} from "@/components/ui/icons";
import { joinNames, playerName, playerNames } from "@/components/lobby/names";

export interface Tally {
  approvals: number;
  rejections: number;
  text: string;
}

export function tallyOf(record: ProposalRecord): Tally {
  const votes = Object.values(record.votes);
  const approvals = votes.filter((vote) => vote === "approve").length;
  const rejections = votes.length - approvals;

  return {
    approvals,
    rejections,
    text: record.approved
      ? `Approved ${approvals} to ${rejections}`
      : // Approvals first either way, as the spec writes it: "2 to 3".
        `Rejected ${approvals} to ${rejections}`,
  };
}

/** Approved or Rejected with the count: a word, an icon and a colour. */
function TallyChip({ record }: { record: ProposalRecord }) {
  const Shape = record.approved ? IconApprove : IconReject;

  return (
    <span
      className={`sl-chip ${record.approved ? "text-success" : "text-fail"}`}
    >
      <Shape size={14} />
      {tallyOf(record).text}
    </span>
  );
}

/** One vote in the list: the summary, and every vote by name when opened. */
function VoteRow({
  view,
  record,
  attempt,
}: {
  view: GameView;
  record: ProposalRecord;
  attempt: number;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();

  return (
    <li className="border-line border-t border-dashed py-2 first:border-t-0">
      <button
        type="button"
        className="flex min-h-11 w-full flex-col items-stretch gap-1 rounded-sm py-1 text-left"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className="flex items-center gap-1.5 text-base font-extrabold">
            <IconChevronDown
              size={18}
              className={`text-ink-muted flex-none transition-transform ${open ? "" : "-rotate-90"}`}
            />
            Quest {record.questIndex + 1}, vote {attempt}
          </span>
          <TallyChip record={record} />
        </span>
        <span className="text-ink-muted text-base leading-snug">
          {playerName(view, record.leaderId)} proposed{" "}
          {joinNames(playerNames(view, record.team))}.
        </span>
      </button>
      <ul
        id={id}
        hidden={!open}
        className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 pb-1 lg:grid-cols-1"
        aria-label={`Votes on quest ${record.questIndex + 1}, vote ${attempt}`}
      >
        {view.players.map((player) => {
          const approved = record.votes[player.id] === "approve";
          const Shape = approved ? IconApprove : IconReject;

          return (
            <li
              key={player.id}
              className="flex min-w-0 items-center gap-1.5 text-base"
            >
              <span className={approved ? "text-success" : "text-fail"}>
                <Shape size={16} />
              </span>
              <span className="min-w-0 truncate">{player.name}</span>
              <span className="text-ink-muted">
                {approved ? "Approve" : "Reject"}
              </span>
            </li>
          );
        })}
      </ul>
    </li>
  );
}

/**
 * Every finished team vote, newest first: who led, the team and the tally.
 * A row opens to show how each player voted. Sits inside a disclosure,
 * which carries the heading.
 */
export function VoteHistory({ view }: { view: GameView }) {
  const attempts = new Map<number, number>();
  const records = view.proposals.map((record) => {
    const attempt = (attempts.get(record.questIndex) ?? 0) + 1;

    attempts.set(record.questIndex, attempt);

    return { record, attempt };
  });

  return (
    <section aria-label="Vote history">
      {records.length === 0 ? (
        <p className="text-ink-muted text-base">No votes yet.</p>
      ) : (
        <ol className="mt-1" reversed>
          {[...records].reverse().map(({ record, attempt }) => (
            <VoteRow
              key={`${record.questIndex}-${attempt}`}
              view={view}
              record={record}
              attempt={attempt}
            />
          ))}
        </ol>
      )}
    </section>
  );
}
