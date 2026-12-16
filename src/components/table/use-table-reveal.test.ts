import { describe, expect, it } from "vitest";
import type { CueName } from "@/client/sound";
import { endingView, type EndingOutcome } from "./table-fixtures";
import {
  endingFrame,
  endingScript,
  ENDING_OPENING,
  LADY_LINE_REST,
  RESULT_TIMELINE,
  REVEAL_TIMELINE,
  type GameOverPhase,
} from "./timelines";
import { EndingClock, REST_AT, type ClockHost } from "./use-table-reveal";

interface Wait {
  due: number;
  run: () => void;
  live: boolean;
}

function phaseOf(outcome: EndingOutcome): GameOverPhase {
  const { phase } = endingView(outcome);

  if (phase.name !== "game_over") {
    throw new Error("Not game over");
  }

  return phase;
}

function fakePage() {
  let now = 0;
  let hidden = false;
  let waits: Array<Wait> = [];
  let watchers: Array<() => void> = [];
  const heard: Array<{ cue: CueName; at: number }> = [];
  const stopped: Array<CueName> = [];

  const host: ClockHost = {
    now: () => now,
    wait: (run, ms) => {
      const wait = { due: now + ms, run, live: true };

      waits.push(wait);

      return () => {
        wait.live = false;
      };
    },
    watch: (change) => {
      watchers.push(change);

      return () => {
        watchers = watchers.filter((w) => w !== change);
      };
    },
    cue: (cue) => {
      heard.push({ cue, at: now });

      return { stop: () => stopped.push(cue) };
    },
  };

  const advance = (ms: number) => {
    const end = now + ms;

    for (;;) {
      waits = waits.filter((w) => w.live);
      const next = hidden
        ? undefined
        : waits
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

  const toggle = (to: boolean) => {
    hidden = to;
    watchers.forEach((change) => change());
  };

  return {
    host,
    heard,
    stopped,
    advance,
    hide: () => toggle(true),
    show: () => toggle(false),
  };
}

describe("the ending script", () => {
  it("is the same for a hit and a miss until the strike", () => {
    const hit = endingScript(phaseOf("hit"));
    const miss = endingScript(phaseOf("miss"));
    const cuesBy = (script: typeof hit, at: number) =>
      script.cues.filter((c) => c.at <= at).map((c) => c.cue);

    for (let at = 0; at < ENDING_OPENING.strike; at += 50) {
      expect(endingFrame(hit, at)).toEqual(endingFrame(miss, at));
      expect(cuesBy(hit, at)).toEqual(cuesBy(miss, at));
    }

    expect(endingFrame(hit, ENDING_OPENING.strike).cues).not.toEqual(
      endingFrame(miss, ENDING_OPENING.strike).cues,
    );
    expect(endingFrame(hit, ENDING_OPENING.strike).struck).toBe(true);
  });

  it("strikes at once when nobody was named", () => {
    const script = endingScript({
      ...phaseOf("miss"),
      reason: "three_quests_failed",
      winner: "evil",
      assassinTargetId: null,
    });

    expect(script.beats.strike).toBe(0);
    expect(script.cues.map((c) => c.cue)).not.toContain("assassin-strike");
  });
});

describe("the ending clock", () => {
  it("plays every beat and cue in order on a visible page", () => {
    const page = fakePage();
    const script = endingScript(phaseOf("miss"));
    const clock = new EndingClock(script, page.host);
    const stop = clock.subscribe(() => {});

    page.advance(6000);

    expect(clock.read()).toBe(script.beats.end);
    expect(page.heard).toEqual(script.cues);
    stop();
  });

  it("reads the wall clock after a hidden tab, lands on the latest beat and drops late cues", () => {
    const page = fakePage();
    const script = endingScript(phaseOf("miss"));
    const clock = new EndingClock(script, page.host);
    const stop = clock.subscribe(() => {});

    page.advance(1000);
    page.hide();
    page.advance(2000);

    expect(clock.read()).toBe(script.beats.solid);

    page.show();

    const beatAt3 = Math.max(
      ...Object.values(script.beats).filter((b) => b <= 3000),
    );

    expect(clock.read()).toBe(beatAt3);
    expect(beatAt3).toBeGreaterThan(ENDING_OPENING.strike);
    expect(page.heard).toEqual([
      { cue: "charm-rise", at: 0 },
      { cue: "good-wins", at: 3000 },
    ]);

    page.advance(3000);

    expect(clock.read()).toBe(script.beats.end);
    expect(page.heard.map((h) => h.cue)).toEqual(["charm-rise", "good-wins"]);
    stop();
  });

  it("seeks to a time and plays only the cues after it", () => {
    const page = fakePage();
    const script = endingScript(phaseOf("hit"));
    const clock = new EndingClock(script, page.host);
    const stop = clock.subscribe(() => {});

    clock.seek(2000);

    expect(clock.read()).toBe(script.beats.solid);

    page.advance(200);

    expect(clock.read()).toBe(script.beats.strike);
    expect(page.heard.map((h) => h.cue)).toEqual([
      "charm-rise",
      "assassin-strike",
    ]);
    stop();
  });

  it("stops its cues when the ending is skipped", () => {
    const page = fakePage();
    const clock = new EndingClock(endingScript(phaseOf("hit")), page.host);
    const stop = clock.subscribe(() => {});

    stop();

    expect(page.stopped).toEqual(["charm-rise"]);
  });
});

describe("results that close themselves", () => {
  it("close the vote, the quest and the Lady's line, but never the answer or the ending", () => {
    expect(REST_AT.vote).not.toBeNull();
    expect(REST_AT.quest).not.toBeNull();
    expect(REST_AT.lady).not.toBeNull();
    expect(REST_AT.answer).toBeNull();
    expect(REST_AT.ending).toBeNull();
  });

  it("rest at least 2.5 seconds after their animation ends", () => {
    expect(REVEAL_TIMELINE.rest - REVEAL_TIMELINE.end).toBeGreaterThanOrEqual(
      1500,
    );
    expect(REVEAL_TIMELINE.rest - REVEAL_TIMELINE.tally).toBeGreaterThanOrEqual(
      3000,
    );
    expect(RESULT_TIMELINE.rest - RESULT_TIMELINE.end).toBeGreaterThanOrEqual(
      2500,
    );
    expect(LADY_LINE_REST).toBeGreaterThanOrEqual(5000);
  });
});
