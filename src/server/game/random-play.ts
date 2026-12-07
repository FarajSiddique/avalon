/**
 * Random play for tests: legal moves and settings picked with a seeded `Rng`.
 * The engine and leak tests drive whole games with it. Not used by the game.
 */

import { TEAM_BALANCE, isPlayerCount } from "@/shared/constants";
import type { GameAction } from "@/shared/protocol";
import { OPTIONAL_ROLES, ROLES, type OptionalRole } from "@/shared/roles";
import { evilRoleCount } from "@/shared/settings";
import type { GameSettings, PlayerId } from "@/shared/views";
import {
  assassinId,
  assassinationCandidates,
  ladyEligible,
  leaderId,
  teamSize,
} from "./engine";
import { shuffle, type Rng } from "./rng";
import type { GameState } from "./state";

/**
 * Optional roles that fit this many seats, chosen at random, with the Lady
 * of the Lake on or off as asked.
 */
export function randomSettings(
  count: number,
  rng: Rng,
  ladyOfTheLake = false,
): GameSettings {
  if (!isPlayerCount(count)) {
    throw new Error("bad count");
  }

  const optionalRoles: Array<OptionalRole> = [];

  for (const role of shuffle(OPTIONAL_ROLES, rng)) {
    const next = {
      optionalRoles: [...optionalRoles, role],
      ladyOfTheLake: false,
    };

    if (rng.int(2) === 1 && evilRoleCount(next) <= TEAM_BALANCE[count].evil) {
      optionalRoles.push(role);
    }
  }

  return { optionalRoles, ladyOfTheLake };
}

export function pick<T>(items: ReadonlyArray<T>, rng: Rng): T {
  const item = items[rng.int(items.length)];

  if (item === undefined) {
    throw new Error("nothing to pick");
  }

  return item;
}

export interface Move {
  actor: PlayerId;
  action: GameAction;
}

/** One legal move for some player, picked at random. */
export function legalMove(s: GameState, rng: Rng): Move {
  const { phase } = s;

  switch (phase.name) {
    case "role_reveal": {
      const waiting = s.playerIds.filter(
        (id) => !phase.confirmedIds.includes(id),
      );

      return { actor: pick(waiting, rng), action: { type: "confirm_role" } };
    }

    case "team_building": {
      const size = teamSize(s);
      const draft = rng.int(3) === 0;
      const team = shuffle(s.playerIds, rng).slice(
        0,
        draft ? rng.int(size + 1) : size,
      );

      return {
        actor: leaderId(s),
        action: {
          type: draft ? "draft_team" : "propose_team",
          playerIds: team,
        },
      };
    }

    case "team_vote": {
      const waiting = s.playerIds.filter((id) => !phase.votes[id]);

      return {
        actor: pick(waiting, rng),
        action: { type: "vote", vote: rng.int(3) === 0 ? "reject" : "approve" },
      };
    }

    case "quest": {
      const actor = pick(
        phase.teamIds.filter((id) => !phase.cards[id]),
        rng,
      );
      const role = s.roles[actor];
      const evil = role !== undefined && ROLES[role].alignment === "evil";

      return {
        actor,
        action: {
          type: "play_card",
          card: evil && rng.int(2) === 0 ? "fail" : "success",
        },
      };
    }

    case "lady": {
      return {
        actor: s.lady?.holderId ?? "",
        action: { type: "lady_examine", targetId: pick(ladyEligible(s), rng) },
      };
    }

    case "assassination": {
      return {
        actor: assassinId(s),
        action: {
          type: "assassinate",
          targetId: pick(assassinationCandidates(s), rng),
        },
      };
    }

    default: {
      throw new Error(`no moves in ${phase.name}`);
    }
  }
}

/** Any move by any seat (often illegal), to check refusals change nothing. */
export function anyMove(s: GameState, rng: Rng): Move {
  const actor = pick([...s.playerIds, "stranger"], rng);
  const team = shuffle(s.playerIds, rng).slice(0, rng.int(6));
  const action = pick<GameAction>(
    [
      { type: "confirm_role" },
      { type: "draft_team", playerIds: team },
      { type: "propose_team", playerIds: team },
      { type: "vote", vote: pick(["approve", "reject"], rng) },
      { type: "play_card", card: pick(["success", "fail"], rng) },
      { type: "assassinate", targetId: pick(s.playerIds, rng) },
      { type: "lady_examine", targetId: pick(s.playerIds, rng) },
    ],
    rng,
  );

  return { actor, action };
}
