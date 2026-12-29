import { describe, expect, it } from "vitest";
import {
  endingView,
  lobbyAfter,
  PLAYER_IDS,
  tableViews,
} from "@/components/table/table-fixtures";
import type { WatchLobbyView } from "@/shared/views";
import { earlyEndLine, earlyEndNotice, endOutcome } from "./early-end";

const game = tableViews.vote;
const ended = { ...lobbyAfter(), endedEarlyBy: PLAYER_IDS.wren };

describe("endOutcome", () => {
  const refused = {
    ok: false,
    error: { code: "NOT_ALLOWED", message: "No." },
  } as const;

  it("is a failure only while the game is still running", () => {
    expect(endOutcome({ ok: true, data: null }, game)).toBe("over");
    expect(endOutcome(refused, game)).toBe("failed");
    expect(endOutcome(refused, endingView("hit"))).toBe("over");
  });
});

describe("earlyEndNotice", () => {
  it("names the player who ended the game to the others", () => {
    expect(earlyEndNotice(game, ended)).toBe("Wren ended the game");
  });

  it("still names a player who has left since", () => {
    const players = ended.players.filter((p) => p.id !== PLAYER_IDS.wren);

    expect(earlyEndNotice(game, { ...ended, players })).toBe(
      "Wren ended the game",
    );
  });

  it("says nothing to the player who ended it, in the lobby, or after a normal reset", () => {
    expect(
      earlyEndNotice(game, {
        ...lobbyAfter(true),
        endedEarlyBy: PLAYER_IDS.wren,
      }),
    ).toBeNull();
    expect(earlyEndNotice(null, ended)).toBeNull();
    expect(earlyEndNotice(ended, ended)).toBeNull();
    expect(earlyEndNotice(game, lobbyAfter())).toBeNull();
  });
});

describe("earlyEndLine", () => {
  it("says who ended the last game", () => {
    expect(earlyEndLine(ended)).toBe("Wren ended the last game early.");
    expect(
      earlyEndLine({ ...lobbyAfter(true), endedEarlyBy: PLAYER_IDS.wren }),
    ).toBe("You ended the last game early.");
  });

  it("names nobody once that player has left", () => {
    const players = ended.players.filter((p) => p.id !== PLAYER_IDS.wren);

    expect(earlyEndLine({ ...ended, players })).toBe(
      "The last game was ended early.",
    );
  });

  it("is absent when the last game was not ended early", () => {
    expect(earlyEndLine(lobbyAfter())).toBeNull();
  });

  it("reads the same on the big screen", () => {
    const { you: _you, ...shared } = ended;
    const watch: WatchLobbyView = { ...shared, stage: "watch", game: null };

    expect(earlyEndLine(watch)).toBe("Wren ended the last game early.");
  });
});
