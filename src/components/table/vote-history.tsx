import { useId, useState } from "react";
import { listNames } from "@/shared/copy";
import type { GameView, PlayerId, ProposalRecord } from "@/shared/views";
import {
  IconApprove,
  IconChevronDown,
  IconHourglass,
  IconReject,
} from "@/components/ui/icons";
import { playerName, playerNames } from "@/components/lobby/names";
import { historyRows, type HistoryRow } from "./history-rows";
import { TimedOutMark } from "./timed-out-mark";
import { CutText } from "./cut-text";
import { leadHistoryLine, timedOutNames } from "./timer-words";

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
      : `Rejected ${approvals} to ${rejections}`,
  };
}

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

function VoteRow({
  view,
  record,
  attempt,
  timedOut,
}: {
  view: GameView;
  record: ProposalRecord;
  attempt: number;
  timedOut: ReadonlyArray<PlayerId>;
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
          {listNames(playerNames(view, record.team))}.
        </span>
        {timedOut.length > 0 ? (
          <span className="text-ink-muted flex flex-wrap items-center gap-x-1.5 text-base leading-snug">
            <TimedOutMark />
            {timedOutNames(view, timedOut)} (counted as Approve)
          </span>
        ) : null}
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
              <span className="min-w-0 truncate">
                <CutText view={view} text={player.name} />
              </span>
              <span className="text-ink-muted">
                {approved ? "Approve" : "Reject"}
              </span>
              {timedOut.includes(player.id) ? <TimedOutMark /> : null}
            </li>
          );
        })}
      </ul>
    </li>
  );
}

function LeadRow({
  view,
  row,
}: {
  view: GameView;
  row: Extract<HistoryRow, { kind: "lead" }>;
}) {
  return (
    <li
      className="border-line border-t border-dashed py-2 first:border-t-0"
      data-history-lead=""
    >
      <span className="flex min-h-11 flex-col justify-center gap-1 py-1">
        <span className="text-base font-extrabold">
          Quest {row.timeout.questIndex + 1} ·{" "}
          {playerName(view, row.timeout.fromId)}
        </span>
        <span className="text-ink-muted flex items-center gap-1.5 text-base leading-snug">
          <IconHourglass size={16} className="text-warning flex-none" />
          {leadHistoryLine(view, row.timeout.fromId)}
        </span>
      </span>
    </li>
  );
}

export function VoteHistory({ view }: { view: GameView }) {
  const rows = historyRows(view);

  return (
    <section aria-label="Vote history">
      {rows.length === 0 ? (
        <p className="text-ink-muted text-base">No votes yet.</p>
      ) : (
        <ol className="mt-1" reversed>
          {[...rows]
            .reverse()
            .map((row) =>
              row.kind === "vote" ? (
                <VoteRow
                  key={`${row.record.questIndex}-${row.attempt}`}
                  view={view}
                  record={row.record}
                  attempt={row.attempt}
                  timedOut={row.timedOut}
                />
              ) : (
                <LeadRow
                  key={`lead-${row.timeout.questIndex}-${row.timeout.fromId}`}
                  view={view}
                  row={row}
                />
              ),
            )}
        </ol>
      )}
    </section>
  );
}
