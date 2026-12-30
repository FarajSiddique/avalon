import { describe, expect, it } from "vitest";
import { ROLES, type Role } from "@/shared/roles";
import type { GameView, PhaseView } from "@/shared/views";
import {
  assassinationView,
  endingView,
  PLAYER_IDS as ids,
  roleViews,
  tableViews,
} from "@/components/table/table-fixtures";
import { roleTip } from "./role-tip";

const EVERY_ROLE: ReadonlyArray<Role> = [
  "merlin",
  "percival",
  "servant",
  "assassin",
  "minion",
  "mordred",
  "morgana",
  "oberon",
];

const TWO_FAILS = "This quest needs two Fails. Yours alone won't sink it.";

const onTeam: PhaseView = {
  name: "quest",
  teamIds: [ids.wren, ids.mira, ids.bram],
  playedIds: [],
  playedCount: 0,
  onTeam: true,
  yourCard: null,
};
const offTeam: PhaseView = {
  name: "quest",
  teamIds: [ids.mira, ids.bram, ids.kay],
  playedIds: [],
  playedCount: 0,
  onTeam: false,
  yourCard: null,
};
const lady = (holderId: string): PhaseView => ({
  name: "lady",
  holderId,
  eligibleIds: [ids.kay],
});

const ACTING: ReadonlyArray<PhaseView> = [
  tableViews.propose.phase,
  tableViews.vote.phase,
  onTeam,
  assassinationView().phase,
];

function as(
  role: Role,
  phase: PhaseView,
  change: Partial<GameView> = {},
): GameView {
  const base = tableViews.propose;

  return {
    ...base,
    phase,
    you: {
      ...base.you,
      role,
      alignment: ROLES[role].alignment,
      knowledge: { kind: "none" },
    },
    ...change,
  };
}

function withRoles(
  optionalRoles: GameView["settings"]["optionalRoles"],
): Partial<GameView> {
  return { settings: { ...tableViews.propose.settings, optionalRoles } };
}

describe("a role tip", () => {
  it.each(EVERY_ROLE)(
    "is there for %s in every phase they act in @10b-check-5",
    (role) => {
      for (const phase of ACTING) {
        expect(roleTip(as(role, phase))).toMatch(/\.$|\?$/);
      }

      expect(roleTip(as(role, lady(ids.wren)))).toMatch(/you can lie/);
    },
  );

  it.each(EVERY_ROLE)(
    "never holds a player's name for %s @10b-check-5",
    (role) => {
      const names = tableViews.propose.players.map((player) => player.name);

      for (const phase of [...ACTING, lady(ids.wren)]) {
        const tip = roleTip(as(role, phase));

        expect(names.filter((name) => tip?.includes(name))).toEqual([]);
      }
    },
  );

  it.each(EVERY_ROLE)(
    "is the same for %s while a team is picked and voted on",
    (role) => {
      expect(roleTip(as(role, tableViews.propose.phase))).toBe(
        roleTip(as(role, tableViews.vote.phase)),
      );
    },
  );

  it.each(EVERY_ROLE)(
    "changes for %s on a two-Fail quest only when they are Evil @10b-check-5",
    (role) => {
      const evil = ROLES[role].alignment === "evil";

      expect(roleTip(as(role, onTeam))).toBe(
        evil ? "Fail sinks the quest. Success buys trust." : "Play Success.",
      );
      expect(roleTip(as(role, onTeam, { questIndex: 3 }))).toBe(
        evil ? TWO_FAILS : "Play Success.",
      );
    },
  );

  it.each(EVERY_ROLE)("is gone for %s when they are off the quest", (role) => {
    expect(roleTip(as(role, offTeam))).toBeNull();
    expect(roleTip(as(role, offTeam, { questIndex: 3 }))).toBeNull();
  });

  it.each(EVERY_ROLE)(
    "is gone for %s at the role reveal, for another Lady and once the game is over",
    (role) => {
      expect(roleTip(as(role, roleViews.merlin.phase))).toBeNull();
      expect(roleTip(as(role, lady(ids.kay)))).toBeNull();
      expect(roleTip(as(role, endingView("hit").phase))).toBeNull();
    },
  );

  it("gives Morgana the Minion's tip when Percival is not in the game", () => {
    const { phase } = tableViews.propose;

    expect(roleTip(as("morgana", phase, withRoles(["morgana"])))).toBe(
      roleTip(as("minion", phase)),
    );
    expect(roleTip(as("morgana", phase))).not.toBe(
      roleTip(as("minion", phase)),
    );
  });

  it("tells Percival they know Merlin when Morgana is not in the game", () => {
    const { phase } = tableViews.propose;

    expect(roleTip(as("percival", phase, withRoles(["percival"])))).toBe(
      "You know who Merlin is. Follow their lead without pointing at them.",
    );
    expect(roleTip(as("percival", phase))).toContain("your two names");
  });
});
