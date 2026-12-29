import {
  assassinationView,
  endingView,
  lobbyAfter,
  PLAYER_IDS,
  roleViews,
  tableViews,
  voteReveal,
} from "../src/components/table/table-fixtures";
import { avatarFor } from "../src/shared/avatar";
import type { GameView, LobbyView, ProposalRecord } from "../src/shared/views";

export const onScreen = (view: GameView): GameView => ({
  ...view,
  bigScreen: true,
});

export const asGuest = (view: GameView): GameView => ({
  ...view,
  you: roleViews.assassin.you,
});

const waitingForGuests: LobbyView["startBlockers"] = [
  {
    kind: "not_ready",
    playerIds: lobbyAfter()
      .players.filter((player) => player.id !== PLAYER_IDS.wren)
      .map((player) => player.id),
  },
];

const waitingForAnselsGuests: LobbyView["startBlockers"] = [
  {
    kind: "not_ready",
    playerIds: lobbyAfter()
      .players.filter(
        ({ id }) => id !== PLAYER_IDS.wren && id !== PLAYER_IDS.ansel,
      )
      .map((player) => player.id),
  },
];

export const endedByHost: LobbyView = {
  ...lobbyAfter(true),
  startBlockers: waitingForGuests,
  endedEarlyBy: PLAYER_IDS.wren,
};

export const endedForGuest: LobbyView = {
  ...lobbyAfter(),
  startBlockers: waitingForGuests,
  endedEarlyBy: PLAYER_IDS.wren,
};

export const endedByLeaver: LobbyView = {
  ...endedForGuest,
  startBlockers: waitingForAnselsGuests,
  players: endedForGuest.players
    .filter((player) => player.id !== PLAYER_IDS.wren)
    .map((player, index) => ({ ...player, isHost: index === 0 })),
};

const rejected: ProposalRecord = {
  ...voteReveal,
  approved: false,
  votes: Object.fromEntries(
    Object.keys(voteReveal.votes).map((id) => [id, "reject" as const]),
  ),
};

const finished = endingView("miss", true).phase;

if (finished.name !== "game_over") {
  throw new Error("The ending fixture is not over");
}

export const lastVoteEnds: GameView = {
  ...tableViews.vote,
  rejections: 5,
  proposals: [...tableViews.vote.proposals, rejected],
  phase: {
    ...finished,
    winner: "evil",
    reason: "five_rejections",
    assassinTargetId: null,
  },
};

export const tenSeats = (view: GameView): GameView => ({
  ...view,
  players: [
    ...view.players,
    ...["Dov", "Edda", "Fenn"].map((name) => ({
      id: `p-${name.toLowerCase()}`,
      name,
      isHost: false,
      connected: true,
      ready: true,
      avatar: avatarFor(`p-${name.toLowerCase()}`),
    })),
  ],
});

export const beforeLastVote: GameView = { ...tableViews.vote, rejections: 4 };

export const hostAssassination = assassinationView(true);

export const hostEnding = endingView("miss", true);

export const newHost = (view: GameView): GameView => ({
  ...view,
  players: view.players.map((player) => ({
    ...player,
    isHost: player.id === PLAYER_IDS.ansel,
  })),
  you: { ...view.you, isHost: false },
});
