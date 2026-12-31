import { LADY_LINE } from "@/components/lobby/summaries";
import {
  IconApprove,
  IconCrown,
  IconEye,
  IconHourglass,
  IconMoon,
  IconShield,
  IconSound,
  IconStar,
  IconTarget,
  IconWaves,
} from "@/components/ui/icons";
import {
  MAX_REJECTIONS,
  QUESTS_TO_WIN,
  QUEST_COUNT,
  failsRequired,
  MIN_PLAYERS,
} from "@/shared/constants";
import { GuideRoles } from "./guide-roles";
import type { GuideRoom } from "./guide-room";
import { GuideSection } from "./guide-section";
import {
  capitalised,
  hardQuestLine,
  numberWord,
  timerLine,
} from "./guide-words";
import { TeamTables } from "./team-tables";

const TO_WIN = numberWord(QUESTS_TO_WIN);
const TO_SINK = numberWord(QUEST_COUNT - QUESTS_TO_WIN + 1);
const REJECTIONS = capitalised(numberWord(MAX_REJECTIONS));
const FAILS = capitalised(numberWord(failsRequired(MIN_PLAYERS, 0)));

export function GuideContent({
  room = null,
  heading,
}: {
  room?: GuideRoom | null;
  heading: "h2" | "h3";
}) {
  const roleHeading = heading === "h2" ? "h3" : "h4";
  const hardQuest = hardQuestLine(room);
  const timer = timerLine(room);

  return (
    <>
      <GuideSection as={heading} title="The idea" icon={<IconMoon />}>
        <p>
          Good and Evil sit at the same table. Good wins by completing {TO_WIN}{" "}
          quests. Evil wins by sinking {TO_SINK}. Evil players know each other.
          Most Good players know nothing.
        </p>
      </GuideSection>
      <GuideSection as={heading} title="A round" icon={<IconCrown />}>
        <p>
          The leader picks a team. Everyone votes on it at the same time. If it
          passes, the team goes on the quest. Then the lead moves to the next
          player.
        </p>
      </GuideSection>
      <GuideSection as={heading} title="The vote" icon={<IconApprove />}>
        <p>
          More than half must approve. A tie fails. {REJECTIONS} rejected teams
          in a row and Evil wins, so don&apos;t reject forever.
        </p>
      </GuideSection>
      <GuideSection as={heading} title="The quest" icon={<IconShield />}>
        <p>
          Each player on the team secretly plays Success or Fail. Good must play
          Success. Evil may play either. {FAILS} Fail sinks the quest. You see
          how many Fails were played, never who played them.
        </p>
        {hardQuest ? <p>{hardQuest}</p> : null}
      </GuideSection>
      <GuideSection as={heading} title="The roles" icon={<IconEye />}>
        <GuideRoles as={roleHeading} room={room} />
      </GuideSection>
      <GuideSection as={heading} title="The last twist" icon={<IconTarget />}>
        <p>
          Merlin knows who is Evil. If Good completes {TO_WIN} quests, the
          Assassin gets one guess at who Merlin is. If they are right, Evil wins
          after all. So Merlin has to help without being noticed.
        </p>
      </GuideSection>
      {room === null || room.settings.ladyOfTheLake ? (
        <GuideSection
          as={heading}
          title="Lady of the Lake"
          icon={<IconWaves />}
          optional={room === null}
        >
          <p>{LADY_LINE}</p>
        </GuideSection>
      ) : null}
      {timer ? (
        <GuideSection
          as={heading}
          title="Turn timer"
          icon={<IconHourglass />}
          optional={room === null}
        >
          <p>{timer}</p>
        </GuideSection>
      ) : null}
      <GuideSection as={heading} title="Team sizes" icon={<IconStar />}>
        <TeamTables room={room} />
      </GuideSection>
      <GuideSection as={heading} title="Talk!" icon={<IconSound />}>
        <p>
          Everything you say is allowed, including lies. Just don&apos;t show
          anyone your screen.
        </p>
      </GuideSection>
    </>
  );
}
