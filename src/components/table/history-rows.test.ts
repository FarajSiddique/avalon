import { describe, expect, it } from "vitest";
import type { PlayerId, ProposalRecord, Vote } from "@/shared/views";
import { historyRows } from "./history-rows";
import { PLAYER_IDS as ids, tableViews } from "./table-fixtures";

const base = tableViews.propose;
const seats = base.players.map((p) => p.id);

function record(
  questIndex: number,
  leaderId: PlayerId,
  approved: boolean,
  rejecters: ReadonlyArray<PlayerId> = [],
): ProposalRecord {
  const votes: Record<PlayerId, Vote> = Object.fromEntries(
    seats.map((id) => [id, rejecters.includes(id) ? "reject" : "approve"]),
  );

  return {
    questIndex,
    leaderId,
    team: [leaderId],
    votes,
    approved,
  };
}

function summary(view: Parameters<typeof historyRows>[0]) {
  return historyRows(view).map((row) =>
    row.kind === "vote"
      ? `vote ${row.record.leaderId} #${row.attempt}${row.timedOut.length > 0 ? ` timed out ${row.timedOut.join("+")}` : ""}`
      : `lead ${row.timeout.fromId}>${row.timeout.toId}`,
  );
}

describe("vote history rows", () => {
  it("keeps plain votes in order with attempts per quest", () => {
    expect(
      summary({
        players: base.players,
        leaderId: ids.mira,
        timeouts: [],
        proposals: [
          record(0, ids.wren, true),
          record(1, ids.ansel, false, seats),
        ],
      }),
    ).toEqual([`vote ${ids.wren} #1`, `vote ${ids.ansel} #1`]);
  });

  it("puts a lead that ran out between the votes around it", () => {
    expect(
      summary({
        players: base.players,
        leaderId: ids.tobias,
        timeouts: [
          { kind: "lead", questIndex: 0, fromId: ids.ansel, toId: ids.mira },
          { kind: "vote", questIndex: 0, playerIds: [ids.tobias] },
        ],
        proposals: [
          record(0, ids.wren, false, seats),
          record(0, ids.mira, true),
        ],
      }),
    ).toEqual([
      `vote ${ids.wren} #1`,
      `lead ${ids.ansel}>${ids.mira}`,
      `vote ${ids.mira} #2 timed out ${ids.tobias}`,
    ]);
  });

  it("marks the vote whose approvals match the players who ran out", () => {
    expect(
      summary({
        players: base.players,
        leaderId: ids.mira,
        timeouts: [{ kind: "vote", questIndex: 0, playerIds: [ids.kay] }],
        proposals: [
          record(0, ids.wren, false, [ids.kay, ids.bram]),
          record(0, ids.ansel, true, [ids.bram]),
        ],
      }),
    ).toEqual([
      `vote ${ids.wren} #1`,
      `vote ${ids.ansel} #2 timed out ${ids.kay}`,
    ]);
  });

  it("marks no vote when more than one could be the one that ran out", () => {
    expect(
      summary({
        players: base.players,
        leaderId: ids.mira,
        timeouts: [{ kind: "vote", questIndex: 0, playerIds: [ids.kay] }],
        proposals: [
          record(0, ids.wren, false, [ids.bram, ids.tobias, ids.ansel]),
          record(0, ids.ansel, true, [ids.bram]),
        ],
      }),
    ).toEqual([`vote ${ids.wren} #1`, `vote ${ids.ansel} #2`]);
  });

  it("orders leads that ran out back to back, before any vote", () => {
    expect(
      summary({
        players: base.players,
        leaderId: ids.tobias,
        timeouts: [
          { kind: "lead", questIndex: 0, fromId: ids.wren, toId: ids.ansel },
          { kind: "lead", questIndex: 0, fromId: ids.ansel, toId: ids.mira },
        ],
        proposals: [record(0, ids.mira, false, seats)],
      }),
    ).toEqual([
      `lead ${ids.wren}>${ids.ansel}`,
      `lead ${ids.ansel}>${ids.mira}`,
      `vote ${ids.mira} #1`,
    ]);
  });
});
