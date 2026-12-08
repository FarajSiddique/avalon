import {
  MAX_REJECTIONS,
  QUESTS_TO_WIN,
  QUEST_TEAM_SIZES,
  failsRequired,
  isPlayerCount,
  type PlayerCount,
} from "@/shared/constants";
import type { ErrorCode, GameAction, ProtocolError } from "@/shared/protocol";
import { ROLES } from "@/shared/roles";
import type { GameSettings, PlayerId, Vote } from "@/shared/views";
import { knowledgeFor } from "./knowledge";
import { shuffle, type Rng } from "./rng";
import { rolesFor } from "./setup";
import type { GameState, Phase } from "./state";

export type ActionResult =
  { ok: true; state: GameState } | { ok: false; error: ProtocolError };

export function startGame(
  input: { playerIds: Array<PlayerId>; settings: GameSettings },
  rng: Rng,
): GameState {
  const count = input.playerIds.length;

  if (!isPlayerCount(count)) {
    throw new Error(`A game needs 5 to 10 players, not ${count}`);
  }

  if (new Set(input.playerIds).size !== count) {
    throw new Error("A seat appears twice in the game");
  }

  const roles = shuffle(rolesFor(count, input.settings), rng);
  const leaderIndex = rng.int(count);
  const firstHolder = input.playerIds[(leaderIndex + count - 1) % count] ?? "";

  return {
    playerIds: [...input.playerIds],
    roles: Object.fromEntries(
      input.playerIds.map((id, i) => [id, roles[i] ?? "servant"]),
    ),
    settings: {
      optionalRoles: [...input.settings.optionalRoles],
      ladyOfTheLake: input.settings.ladyOfTheLake,
    },
    questIndex: 0,
    leaderIndex,
    rejections: 0,
    quests: [],
    proposals: [],
    phase: { name: "role_reveal", confirmedIds: [] },
    lady: input.settings.ladyOfTheLake
      ? { holderId: firstHolder, pastHolderIds: [] }
      : null,
    ladyResults: {},
  };
}

function refuse(code: ErrorCode, message: string): ActionResult {
  return { ok: false, error: { code, message } };
}

function moveTo(state: GameState, phase: Phase): ActionResult {
  return { ok: true, state: { ...state, phase } };
}

function playerCount(state: GameState): PlayerCount {
  const count = state.playerIds.length;

  if (!isPlayerCount(count)) {
    throw new Error(`A game has 5 to 10 players, not ${count}`);
  }

  return count;
}

export function teamSize(state: GameState): number {
  return QUEST_TEAM_SIZES[playerCount(state)][state.questIndex] ?? 0;
}

export function leaderId(state: GameState): PlayerId {
  return state.playerIds[state.leaderIndex] ?? "";
}

export function ladyEligible(state: GameState): Array<PlayerId> {
  const { lady } = state;

  if (!lady) {
    return [];
  }

  return state.playerIds.filter(
    (id) => id !== lady.holderId && !lady.pastHolderIds.includes(id),
  );
}

export function assassinId(state: GameState): PlayerId {
  return state.playerIds.find((id) => state.roles[id] === "assassin") ?? "";
}

export function assassinationCandidates(state: GameState): Array<PlayerId> {
  const assassin = assassinId(state);
  const known = knowledgeFor(state, assassin);
  const allies = known.kind === "evil" ? known.allyIds : [];

  return state.playerIds.filter(
    (id) => id !== assassin && !allies.includes(id),
  );
}

function checkTeam(
  state: GameState,
  actorId: PlayerId,
  ids: Array<PlayerId>,
  proposal: boolean,
): ProtocolError | null {
  const size = teamSize(state);

  if (state.phase.name !== "team_building") {
    return { code: "NOT_ALLOWED", message: "No team is being picked." };
  }

  if (actorId !== leaderId(state)) {
    return { code: "NOT_ALLOWED", message: "Only the leader picks the team." };
  }

  if (new Set(ids).size !== ids.length) {
    return {
      code: "INVALID_PAYLOAD",
      message: "A player is on the team twice.",
    };
  }

  if (ids.some((id) => !state.playerIds.includes(id))) {
    return {
      code: "INVALID_PAYLOAD",
      message: "That player is not in this game.",
    };
  }

  if (proposal ? ids.length !== size : ids.length > size) {
    return {
      code: "INVALID_PAYLOAD",
      message: `This quest takes ${size} players.`,
    };
  }

  return null;
}

function allVotes(
  state: GameState,
  votes: Partial<Record<PlayerId, Vote>>,
): Record<PlayerId, Vote> | null {
  const complete: Record<PlayerId, Vote> = {};

  for (const id of state.playerIds) {
    const vote = votes[id];

    if (!vote) {
      return null;
    }

    complete[id] = vote;
  }

  return complete;
}

export function applyAction(
  state: GameState,
  actorId: PlayerId,
  action: GameAction,
): ActionResult {
  if (!state.playerIds.includes(actorId)) {
    return refuse("NOT_IN_ROOM", "You are not in this game.");
  }

  const { phase } = state;

  switch (action.type) {
    case "confirm_role": {
      if (phase.name !== "role_reveal") {
        return refuse("NOT_ALLOWED", "Roles are not being revealed.");
      }

      if (phase.confirmedIds.includes(actorId)) {
        return refuse("NOT_ALLOWED", "You have already confirmed your role.");
      }

      const confirmedIds = [...phase.confirmedIds, actorId];

      return confirmedIds.length === state.playerIds.length
        ? moveTo(state, { name: "team_building", draftIds: [] })
        : moveTo(state, { name: "role_reveal", confirmedIds });
    }

    case "draft_team": {
      const error = checkTeam(state, actorId, action.playerIds, false);

      return error
        ? { ok: false, error }
        : moveTo(state, {
            name: "team_building",
            draftIds: [...action.playerIds],
          });
    }

    case "propose_team": {
      const error = checkTeam(state, actorId, action.playerIds, true);

      return error
        ? { ok: false, error }
        : moveTo(state, {
            name: "team_vote",
            teamIds: [...action.playerIds],
            votes: {},
          });
    }

    case "vote": {
      if (phase.name !== "team_vote") {
        return refuse("NOT_ALLOWED", "There is no vote now.");
      }

      if (phase.votes[actorId]) {
        return refuse("NOT_ALLOWED", "You have already voted.");
      }

      const votes = { ...phase.votes, [actorId]: action.vote };
      const complete = allVotes(state, votes);

      return complete
        ? finishVote(state, phase.teamIds, complete)
        : moveTo(state, { ...phase, votes });
    }

    case "play_card": {
      if (phase.name !== "quest") {
        return refuse("NOT_ALLOWED", "There is no quest now.");
      }

      if (!phase.teamIds.includes(actorId)) {
        return refuse("NOT_ALLOWED", "You are not on this quest.");
      }

      if (phase.cards[actorId]) {
        return refuse("NOT_ALLOWED", "You have already played a card.");
      }

      const role = state.roles[actorId];

      if (action.card === "fail" && role && ROLES[role].alignment === "good") {
        return refuse("NOT_ALLOWED", "Good players must play Success.");
      }

      const cards = { ...phase.cards, [actorId]: action.card };

      if (!phase.teamIds.every((id) => cards[id])) {
        return moveTo(state, { ...phase, cards });
      }

      const failCount = phase.teamIds.filter(
        (id) => cards[id] === "fail",
      ).length;

      return finishQuest(state, phase.teamIds, failCount);
    }

    case "lady_examine": {
      const { lady } = state;

      if (phase.name !== "lady" || !lady) {
        return refuse(
          "NOT_ALLOWED",
          "The Lady of the Lake is not in play now.",
        );
      }

      if (actorId !== lady.holderId) {
        return refuse("NOT_ALLOWED", "Only the Lady's holder examines.");
      }

      if (!ladyEligible(state).includes(action.targetId)) {
        return refuse("INVALID_PAYLOAD", "You cannot examine that player.");
      }

      const role = state.roles[action.targetId];

      if (!role) {
        throw new Error(`no role for ${action.targetId}`);
      }

      const result = {
        playerId: action.targetId,
        alignment: ROLES[role].alignment,
      };

      return moveTo(
        {
          ...state,
          lady: {
            holderId: action.targetId,
            pastHolderIds: [...lady.pastHolderIds, lady.holderId],
          },
          ladyResults: {
            ...state.ladyResults,
            [lady.holderId]: [
              ...(state.ladyResults[lady.holderId] ?? []),
              result,
            ],
          },
        },
        { name: "team_building", draftIds: [] },
      );
    }

    case "assassinate": {
      if (phase.name !== "assassination") {
        return refuse("NOT_ALLOWED", "There is no assassination now.");
      }

      if (state.roles[actorId] !== "assassin") {
        return refuse("NOT_ALLOWED", "Only the Assassin names Merlin.");
      }

      if (!assassinationCandidates(state).includes(action.targetId)) {
        return refuse("INVALID_PAYLOAD", "You cannot name that player.");
      }

      const hit = state.roles[action.targetId] === "merlin";

      return moveTo(state, {
        name: "game_over",
        winner: hit ? "evil" : "good",
        reason: hit ? "merlin_assassinated" : "merlin_survived",
        assassinTargetId: action.targetId,
      });
    }
  }
}

function finishVote(
  state: GameState,
  teamIds: Array<PlayerId>,
  votes: Record<PlayerId, Vote>,
): ActionResult {
  const approvals = state.playerIds.filter(
    (id) => votes[id] === "approve",
  ).length;
  const approved = approvals * 2 > state.playerIds.length;
  const next: GameState = {
    ...state,
    leaderIndex: (state.leaderIndex + 1) % state.playerIds.length,
    rejections: approved ? 0 : state.rejections + 1,
    proposals: [
      ...state.proposals,
      {
        questIndex: state.questIndex,
        leaderId: leaderId(state),
        team: teamIds,
        votes,
        approved,
      },
    ],
  };

  if (approved) {
    return moveTo(next, { name: "quest", teamIds, cards: {} });
  }

  if (next.rejections >= MAX_REJECTIONS) {
    return moveTo(next, {
      name: "game_over",
      winner: "evil",
      reason: "five_rejections",
      assassinTargetId: null,
    });
  }

  return moveTo(next, { name: "team_building", draftIds: [] });
}

function finishQuest(
  state: GameState,
  team: Array<PlayerId>,
  failCount: number,
): ActionResult {
  const outcome =
    failCount >= failsRequired(playerCount(state), state.questIndex)
      ? "fail"
      : "success";
  const quests = [...state.quests, { team, failCount, outcome } as const];
  const count = (o: "success" | "fail") =>
    quests.filter((q) => q.outcome === o).length;
  const next: GameState = { ...state, quests };

  if (count("fail") >= QUESTS_TO_WIN) {
    return moveTo(next, {
      name: "game_over",
      winner: "evil",
      reason: "three_quests_failed",
      assassinTargetId: null,
    });
  }

  if (count("success") >= QUESTS_TO_WIN) {
    return moveTo(next, { name: "assassination" });
  }

  const ladyNow = next.lady !== null && LADY_AFTER_QUESTS.has(quests.length);

  return moveTo(
    { ...next, questIndex: state.questIndex + 1 },
    ladyNow ? { name: "lady" } : { name: "team_building", draftIds: [] },
  );
}

const LADY_AFTER_QUESTS: ReadonlySet<number> = new Set([2, 3, 4]);
