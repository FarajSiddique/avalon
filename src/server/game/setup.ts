import { TEAM_BALANCE, type PlayerCount } from "@/shared/constants";
import { ROLES, type Role } from "@/shared/roles";
import { tooManyEvilRoles } from "@/shared/settings";
import type { GameSettings, StartBlocker } from "@/shared/views";

export function settingsBlockers(
  playerCount: number,
  settings: GameSettings,
): Array<StartBlocker> {
  const evil = tooManyEvilRoles(playerCount, settings);

  return evil ? [evil] : [];
}

export function rolesFor(
  playerCount: PlayerCount,
  settings: GameSettings,
): Array<Role> {
  if (tooManyEvilRoles(playerCount, settings)) {
    throw new Error(`Too many Evil roles for ${playerCount} players`);
  }

  const balance = TEAM_BALANCE[playerCount];
  const chosen = (alignment: "good" | "evil") =>
    settings.optionalRoles.filter(
      (role) => ROLES[role].alignment === alignment,
    );
  const good: Array<Role> = ["merlin", ...chosen("good")];
  const evil: Array<Role> = ["assassin", ...chosen("evil")];

  return [
    ...good,
    ...Array<Role>(balance.good - good.length).fill("servant"),
    ...evil,
    ...Array<Role>(balance.evil - evil.length).fill("minion"),
  ];
}
