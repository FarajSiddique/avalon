import { describe, expect, it } from "vitest";
import { noop } from "@/client/no-subscription";
import { BIG_SCREEN_REVEAL } from "@/components/table/timelines";
import type { WatchGameView } from "@/shared/views";
import { game, proposal, quests } from "./watch-fixtures";
import {
  firstHeld,
  heldAfter,
  heldClosed,
  HoldClock,
  holdFor,
  newsIn,
  revealKind,
  type Clocks,
  type HoldHost,
  type WatchHeld,
} from "./watch-reveal";

interface Wait {
  due: number;
  run: () => void;
  live: boolean;
}

function fakeHost() {
  let now = 0;
  let waits: Array<Wait> = [];

  const host: HoldHost = {
    now: () => now,
    wait: (run, ms) => {
      const wait = { due: now + ms, run, live: true };

      waits.push(wait);

      return () => {
        wait.live = false;
      };
    },
  };

  const advance = (ms: number) => {
    const end = now + ms;

    for (;;) {
      waits = waits.filter((w) => w.live);
      const next = waits
        .filter((w) => w.due <= end)
        .toSorted((a, b) => a.due - b.due)[0];

      if (!next) {
        break;
      }

      now = next.due;
      next.live = false;
      next.run();
    }

    now = end;
  };

  return { host, advance, at: () => now };
}

const quiet: Clocks = (news) => ({
  motion: { subscribe: () => noop, read: () => -1 },
  hold: new HoldClock(holdFor(news)),
});

function follow(held: WatchHeld, next: WatchGameView, link = held.link) {
  return heldAfter(held, "KNGT", next, link, quiet);
}

const building = game({ name: "team_building", teamSize: 2, draftIds: [] });
const voting = game({
  name: "team_vote",
  teamIds: ["wren", "kay"],
  votedIds: ["wren"],
});
const approved = game(
  { name: "quest", teamIds: ["wren", "kay"], playedCount: 0 },
  { proposals: [proposal(0, true)] },
);
const questDone = game(
  { name: "team_building", teamSize: 3, draftIds: [] },
  {
    quests: quests(["fail"]),
    proposals: [proposal(0, true)],
    score: { good: 0, evil: 1 },
  },
);

describe("the big screen's reveal hold", () => {
  it("shows a result from the moment it arrives until the hold ends", () => {
    const { host, advance } = fakeHost();
    const hold = new HoldClock(BIG_SCREEN_REVEAL.vote, host);
    let changes = 0;

    advance(1234);
    const stop = hold.subscribe(() => {
      changes += 1;
    });

    expect(hold.until()).toBe(1234 + BIG_SCREEN_REVEAL.vote);
    advance(BIG_SCREEN_REVEAL.vote - 1);
    expect(hold.read()).toBe(false);
    expect(changes).toBe(0);
    advance(1);
    expect(hold.read()).toBe(true);
    expect(changes).toBe(1);
    stop();
  });

  it("keeps its start when it is subscribed again", () => {
    const { host, advance } = fakeHost();
    const hold = new HoldClock(BIG_SCREEN_REVEAL.quest, host);

    hold.subscribe(noop)();
    advance(5000);
    hold.subscribe(noop);
    advance(BIG_SCREEN_REVEAL.quest - 5000);
    expect(hold.read()).toBe(true);
  });

  it("holds a vote 6 s, a quest 7 s and the ending for its script", () => {
    const vote = newsIn("KNGT", voting, approved)[0];
    const quest = newsIn("KNGT", approved, questDone)[0];

    expect(vote && holdFor(vote)).toBe(BIG_SCREEN_REVEAL.vote);
    expect(quest && holdFor(quest)).toBe(BIG_SCREEN_REVEAL.quest);

    const over = game({
      name: "game_over",
      winner: "evil",
      reason: "five_rejections",
      roles: {},
      assassinTargetId: null,
    });
    const ending = newsIn("KNGT", building, over).find(
      (news) => news.kind === "ending",
    );

    expect(ending && holdFor(ending)).toBe(2500);
  });
});

describe("what the big screen reveals", () => {
  it("shows no reveal on its first view, even with results in it", () => {
    expect(revealKind(firstHeld(questDone, 1))).toBeNull();
  });

  it("opens the vote reveal when a vote's result arrives, then moves on", () => {
    const held = follow(firstHeld(voting, 1), approved);

    expect(revealKind(held)).toBe("vote");
    expect(held.open?.hold.length).toBe(BIG_SCREEN_REVEAL.vote);
    expect(held.open?.before).toBe(voting);
    expect(revealKind(heldClosed(held))).toBeNull();
  });

  it("opens the quest reveal when a quest's result arrives", () => {
    const held = follow(firstHeld(approved, 1), questDone);

    expect(revealKind(held)).toBe("quest");
    expect(held.open?.hold.length).toBe(BIG_SCREEN_REVEAL.quest);
  });

  it("gives a lead that times out no reveal and no hold", () => {
    const timedOut = game(
      { name: "team_building", teamSize: 2, draftIds: [] },
      {
        leaderId: "ansel",
        rejections: 1,
        timeouts: [
          { kind: "lead", questIndex: 0, fromId: "kay", toId: "ansel" },
        ],
      },
    );
    const held = follow(firstHeld(building, 1), timedOut);

    expect(newsIn("KNGT", building, timedOut)).toEqual([]);
    expect(revealKind(held)).toBeNull();
  });

  it("lands on the end state on the first view of a new socket", () => {
    const held = follow(firstHeld(voting, 1), approved, 2);

    expect(revealKind(held)).toBeNull();
    expect(held.link).toBe(2);
  });

  it("queues news that arrives during a hold behind it", () => {
    const voted = follow(firstHeld(voting, 1), approved);
    const both = follow(voted, questDone);

    expect(revealKind(both)).toBe("vote");
    expect(both.queue.map((shown) => shown.news.kind)).toEqual(["quest"]);
    expect(revealKind(heldClosed(both))).toBe("quest");
  });

  it("plays the last quest, then the ending, when a quest ends the game", () => {
    const lastQuest = game(
      { name: "quest", teamIds: ["wren", "kay"], playedCount: 1 },
      { quests: quests(["fail", "fail"]), proposals: [proposal(2, true)] },
    );
    const over = game(
      {
        name: "game_over",
        winner: "evil",
        reason: "three_quests_failed",
        roles: {},
        assassinTargetId: null,
      },
      {
        quests: quests(["fail", "fail", "fail"]),
        proposals: [proposal(2, true)],
      },
    );
    const held = follow(firstHeld(lastQuest, 1), over);

    expect(revealKind(held)).toBe("quest");
    expect(revealKind(heldClosed(held))).toBe("ending");
  });

  it("holds the third quest for its full hold when a quick assassination ends the game", () => {
    const thirdQuest = game(
      { name: "quest", teamIds: ["wren", "kay"], playedCount: 1 },
      {
        quests: quests(["success", "success"]),
        proposals: [proposal(2, true)],
        score: { good: 2, evil: 0 },
      },
    );
    const won = { quests: quests(["success", "success", "success"]) };
    const assassination = game({ name: "assassination" }, won);
    const over = game(
      {
        name: "game_over",
        winner: "evil",
        reason: "merlin_assassinated",
        roles: {},
        assassinTargetId: "wren",
      },
      won,
    );
    const questOpen = follow(firstHeld(thirdQuest, 1), assassination);
    const struck = follow(questOpen, over);

    expect(revealKind(struck)).toBe("quest");
    expect(struck.open).toBe(questOpen.open);
    expect(struck.queue.map((shown) => shown.news.kind)).toEqual(["ending"]);
    expect(revealKind(heldClosed(struck))).toBe("ending");
  });

  it("keeps the ending playing across a reconnect, and drops it for a new game", () => {
    const over = game({
      name: "game_over",
      winner: "good",
      reason: "merlin_survived",
      roles: {},
      assassinTargetId: "kay",
    });
    const assassination = game({ name: "assassination" });
    const playing = follow(firstHeld(assassination, 1), over);

    expect(revealKind(playing)).toBe("ending");
    expect(revealKind(follow(playing, over, 2))).toBe("ending");

    const next = game({ name: "role_reveal", confirmedIds: [] });

    expect(revealKind(follow(playing, next))).toBeNull();
  });
});
