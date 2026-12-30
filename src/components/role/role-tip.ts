import type { Role } from "@/shared/roles";
import type { GameView } from "@/shared/views";

interface RoleTips {
  readonly team: string;
  readonly quest: string;
  readonly assassination: string;
}

const PLAY_SUCCESS = "Play Success.";
const FAIL_OR_TRUST = "Fail sinks the quest. Success buys trust.";
const TWO_FAILS = "This quest needs two Fails. Yours alone won't sink it.";
const LIKE_MERLIN = "Act like you could be Merlin.";
const TELL_THE_ASSASSIN = "Tell the Assassin who you suspect.";
const LADY =
  "Pick someone you're unsure about. Only you see the answer, and you can lie about it.";
const PERCIVAL_ALONE =
  "You know who Merlin is. Follow their lead without pointing at them.";

const TIPS: Readonly<Record<Role, RoleTips>> = {
  merlin: {
    team: "Steer the table away from Evil, but don't be right every time.",
    quest: PLAY_SUCCESS,
    assassination: "Stay calm. Don't react to the names they mention.",
  },
  percival: {
    team: "Watch your two names. The one who helps Good is probably Merlin.",
    quest: PLAY_SUCCESS,
    assassination: LIKE_MERLIN,
  },
  servant: {
    team: "Look at who was on failed quests, and who approved those teams.",
    quest: PLAY_SUCCESS,
    assassination: LIKE_MERLIN,
  },
  assassin: {
    team: "Get Evil onto the team. Notice who seems to know too much.",
    quest: FAIL_OR_TRUST,
    assassination: "Who kept avoiding Evil without saying why?",
  },
  minion: {
    team: "Get Evil onto the team without looking eager.",
    quest: FAIL_OR_TRUST,
    assassination: TELL_THE_ASSASSIN,
  },
  mordred: {
    team: "Merlin can't see you. Act like a loyal knight.",
    quest: FAIL_OR_TRUST,
    assassination: TELL_THE_ASSASSIN,
  },
  morgana: {
    team: "Percival thinks you may be Merlin. Act like it.",
    quest: FAIL_OR_TRUST,
    assassination: TELL_THE_ASSASSIN,
  },
  oberon: {
    team: "You're Evil, but alone. Work out who else is.",
    quest: FAIL_OR_TRUST,
    assassination: TELL_THE_ASSASSIN,
  },
};

function teamTip(view: GameView): string {
  const { role } = view.you;
  const { optionalRoles } = view.settings;

  if (role === "morgana" && !optionalRoles.includes("percival")) {
    return TIPS.minion.team;
  }

  if (role === "percival" && !optionalRoles.includes("morgana")) {
    return PERCIVAL_ALONE;
  }

  return TIPS[role].team;
}

export function roleTip(view: GameView): string | null {
  const { phase, you } = view;

  switch (phase.name) {
    case "team_building":
    case "team_vote":
      return teamTip(view);
    case "quest":
      if (!phase.onTeam) {
        return null;
      }

      return you.alignment === "evil" &&
        view.quests[view.questIndex]?.failsRequired === 2
        ? TWO_FAILS
        : TIPS[you.role].quest;
    case "lady":
      return phase.holderId === you.id ? LADY : null;
    case "assassination":
      return TIPS[you.role].assassination;
    case "role_reveal":
    case "game_over":
      return null;
  }
}
