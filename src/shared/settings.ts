import { TEAM_BALANCE, isPlayerCount } from "./constants";
import { ROLES } from "./roles";
import type { GameSettings, StartBlocker } from "./views";

export const LADY_BEST_FROM = 7;

export function evilRoleCount(settings: GameSettings): number {
  return (
    1 +
    settings.optionalRoles.filter((role) => ROLES[role].alignment === "evil")
      .length
  );
}

export function tooManyEvilRoles(
  playerCount: number,
  settings: GameSettings,
): Extract<StartBlocker, { kind: "too_many_evil_roles" }> | null {
  if (!isPlayerCount(playerCount)) {
    return null;
  }

  const allowed = TEAM_BALANCE[playerCount].evil;

  return evilRoleCount(settings) > allowed
    ? { kind: "too_many_evil_roles", allowed }
    : null;
}

export type SettingsHint =
  | { kind: "lady_few_players"; bestFrom: number }
  | { kind: "percival_without_morgana" }
  | { kind: "morgana_without_percival" };

export function settingsHints(
  playerCount: number,
  settings: GameSettings,
): Array<SettingsHint> {
  const hints: Array<SettingsHint> = [];
  const percival = settings.optionalRoles.includes("percival");
  const morgana = settings.optionalRoles.includes("morgana");

  if (percival && !morgana) {
    hints.push({ kind: "percival_without_morgana" });
  }

  if (morgana && !percival) {
    hints.push({ kind: "morgana_without_percival" });
  }

  if (settings.ladyOfTheLake && playerCount < LADY_BEST_FROM) {
    hints.push({ kind: "lady_few_players", bestFrom: LADY_BEST_FROM });
  }

  return hints;
}
