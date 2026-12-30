import {
  assassinationView,
  PLAYER_IDS,
  tableViews,
} from "../src/components/table/table-fixtures";
import type { GameView } from "../src/shared/views";
import { asGuest } from "./end-game-views";

const base = tableViews.propose;
const { wren, ansel, mira, bram, tobias, isolde } = PLAYER_IDS;
const teamIds = [wren, mira, bram];

const seen = (phase: GameView["phase"]): GameView => ({ ...base, phase });

const lady = (holderId: string): GameView => ({
  ...seen({
    name: "lady",
    holderId,
    eligibleIds: [ansel, mira, bram],
  }),
  settings: { ...base.settings, ladyOfTheLake: true },
  ladyHolderId: holderId,
});

export const PHASE_VIEWS: ReadonlyArray<{ name: string; view: GameView }> = [
  { name: "team building, leader", view: base },
  { name: "team building, other player", view: asGuest(base) },
  { name: "team vote, leader", view: tableViews.vote },
  { name: "team vote, other player", view: asGuest(tableViews.vote) },
  {
    name: "quest, leader on the team",
    view: seen({
      name: "quest",
      teamIds,
      playedIds: [mira],
      playedCount: 1,
      onTeam: true,
      yourCard: null,
    }),
  },
  {
    name: "quest, other player",
    view: asGuest(
      seen({
        name: "quest",
        teamIds,
        playedIds: [mira],
        playedCount: 1,
        onTeam: false,
        yourCard: null,
      }),
    ),
  },
  { name: "Lady of the Lake, holder", view: lady(wren) },
  { name: "Lady of the Lake, other player", view: asGuest(lady(ansel)) },
  {
    name: "assassination, Assassin",
    view: {
      ...assassinationView(true),
      phase: {
        name: "assassination",
        assassinId: wren,
        candidateIds: [ansel, mira, tobias, isolde],
      },
    },
  },
  { name: "assassination, leader who waits", view: assassinationView() },
];

const LONG_NAMES = [
  "Bartholomew Wick",
  "Wilhelmina Grey",
  "Maximilian Oaks",
  "Christabel Moon",
  "Theodora Winter",
  "Evangeline Marsh",
  "Constantine Fox",
];

export function crowded(view: GameView): GameView {
  return {
    ...view,
    settings: { ...view.settings, turnTimer: 120 },
    turn: { endsAt: 100_000, serverNow: 0 },
    players: view.players.map((player, seat) => ({
      ...player,
      name: LONG_NAMES[seat] ?? player.name,
    })),
  };
}
