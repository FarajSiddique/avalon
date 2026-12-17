import type {
  GameView,
  PlayerId,
  ProposalRecord,
  TurnTimeout,
} from "@/shared/views";

type LeadTimeout = Extract<TurnTimeout, { kind: "lead" }>;

export type HistoryRow =
  | {
      kind: "vote";
      record: ProposalRecord;
      attempt: number;
      timedOut: Array<PlayerId>;
    }
  | { kind: "lead"; timeout: LeadTimeout };

type History = Pick<
  GameView,
  "players" | "leaderId" | "proposals" | "timeouts"
>;

function rowLeader(row: HistoryRow): PlayerId {
  return row.kind === "vote" ? row.record.leaderId : row.timeout.fromId;
}

function rowQuest(row: HistoryRow): number {
  return row.kind === "vote" ? row.record.questIndex : row.timeout.questIndex;
}

function voteRows(proposals: ReadonlyArray<ProposalRecord>): Array<HistoryRow> {
  const attempts = new Map<number, number>();

  return proposals.map((record) => {
    const attempt = (attempts.get(record.questIndex) ?? 0) + 1;

    attempts.set(record.questIndex, attempt);

    return { kind: "vote", record, attempt, timedOut: [] };
  });
}

function inOrder(view: History): Array<HistoryRow> {
  const votes = voteRows(view.proposals);
  const leads: Array<HistoryRow> = view.timeouts.flatMap((timeout) =>
    timeout.kind === "lead" ? [{ kind: "lead" as const, timeout }] : [],
  );

  if (leads.length === 0) {
    return votes;
  }

  const seats = view.players.map((p) => p.id);
  const before = (id: PlayerId) =>
    seats[(seats.indexOf(id) - 1 + seats.length) % seats.length] ?? id;
  const backwards: Array<HistoryRow> = [];
  let cursor = before(view.leaderId);

  while (votes.length > 0 || leads.length > 0) {
    const vote = votes.at(-1);
    const lead = leads.at(-1);
    let takeLead: boolean;

    if (!vote || !lead) {
      takeLead = !vote;
    } else if (rowQuest(vote) !== rowQuest(lead)) {
      takeLead = rowQuest(lead) > rowQuest(vote);
    } else {
      takeLead = rowLeader(lead) === cursor && rowLeader(vote) !== cursor;
    }

    const row = takeLead ? leads.pop() : votes.pop();

    if (!row) {
      break;
    }

    backwards.push(row);
    cursor = before(rowLeader(row));
  }

  return backwards.reverse();
}

function allApproved(record: ProposalRecord, ids: ReadonlyArray<PlayerId>) {
  return ids.every((id) => record.votes[id] === "approve");
}

export function historyRows(view: History): Array<HistoryRow> {
  const rows = inOrder(view);
  let at = 0;

  const seek = (match: (row: HistoryRow) => boolean): number => {
    const found = rows.findIndex((row, i) => i >= at && match(row));

    if (found !== -1) {
      at = found + 1;
    }

    return found;
  };

  for (const timeout of view.timeouts) {
    if (timeout.kind === "lead") {
      seek((row) => row.kind === "lead" && row.timeout === timeout);
    } else if (timeout.kind === "quest") {
      seek(
        (row) =>
          row.kind === "vote" &&
          row.record.questIndex === timeout.questIndex &&
          row.record.approved,
      );
    } else if (timeout.kind === "vote") {
      const candidates = rows.filter(
        (row, i) =>
          i >= at &&
          row.kind === "vote" &&
          row.record.questIndex === timeout.questIndex &&
          allApproved(row.record, timeout.playerIds),
      );
      const [only] = candidates;

      if (candidates.length === 1 && only?.kind === "vote") {
        at = rows.indexOf(only) + 1;
        only.timedOut = [...timeout.playerIds];
      }
    }
  }

  return rows;
}
