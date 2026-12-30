import { AlignmentTag } from "@/components/lobby/alignment-tag";
import { ROLES } from "@/shared/roles";
import type { GuideRoom } from "./guide-room";
import { knowledgeLine, roleRows } from "./guide-words";

export function GuideRoles({
  as: Heading,
  room,
}: {
  as: "h3" | "h4";
  room: GuideRoom | null;
}) {
  return (
    <ul>
      {roleRows(room).map(({ role, optional }) => (
        <li
          key={role}
          data-guide-role={role}
          className="border-line border-t border-dashed py-3 first:border-t-0 first:pt-0 last:pb-0"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Heading className="text-ink text-[1.0625rem] font-bold">
              {ROLES[role].name}
            </Heading>
            <AlignmentTag alignment={ROLES[role].alignment} />
            {optional ? (
              <span className="sl-chip text-ink-muted">Optional</span>
            ) : null}
          </div>
          <p className="mt-1 text-base leading-snug">{ROLES[role].summary}</p>
          <p className="text-ink-muted mt-1 text-base leading-snug">
            {knowledgeLine(role, room)}
          </p>
        </li>
      ))}
    </ul>
  );
}
