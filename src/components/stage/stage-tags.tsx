import { useRef, type ReactNode } from "react";
import { ROLES, type Role } from "@/shared/roles";
import {
  IconApprove,
  IconCheck,
  IconCrown,
  IconDagger,
  IconHourglass,
  IconMirror,
  IconMoon,
  IconReject,
  IconRing,
  IconShield,
  IconStar,
  IconTarget,
} from "@/components/ui/icons";
import type { TablePlayer } from "@/components/three/types";
import "@/components/table/table-stage.css";
import { useTagLayer } from "@/components/stage/stage-context";
import { cutNames } from "@/components/table/cut-names";

type SeatStatus =
  | "chosen"
  | "voted"
  | "waiting"
  | "approve"
  | "reject"
  | "played"
  | "choosing"
  | "named"
  | "ready"
  | "away";

const STATUS: Record<
  SeatStatus,
  { label: string; tone: string; icon: (props: { size?: number }) => ReactNode }
> = {
  chosen: { label: "Chosen", tone: "text-accent", icon: IconStar },
  voted: { label: "Voted", tone: "text-ink", icon: IconCheck },
  waiting: { label: "Waiting", tone: "text-ink-muted", icon: IconRing },
  approve: { label: "Approve", tone: "text-success", icon: IconApprove },
  reject: { label: "Reject", tone: "text-fail", icon: IconReject },
  played: { label: "Played", tone: "text-ink", icon: IconCheck },
  choosing: { label: "Choosing", tone: "text-ink-muted", icon: IconRing },
  named: { label: "Named", tone: "text-fail", icon: IconTarget },
  ready: { label: "Ready", tone: "text-success", icon: IconCheck },
  away: { label: "Away", tone: "text-ink-muted", icon: IconMoon },
};

export interface SeatMark {
  status?: SeatStatus;
  leader?: boolean;
  chosen?: boolean;
  role?: Role;
  lady?: "still" | "glow" | "pass";
  blocked?: string;
  hurry?: boolean;
  evil?: boolean;
}

function roleLabel(role: Role): string {
  const { name, alignment } = ROLES[role];

  return `${name}, ${alignment === "good" ? "Good" : "Evil"}`;
}

function tagLabel(player: TablePlayer, mark?: SeatMark): string {
  const status = statusOf(player, mark);
  const name = player.isYou ? `${player.name} (you)` : player.name;
  const parts = [mark?.lady ? `${name} holds the Lady of the Lake` : name];

  if (mark?.evil) {
    parts.push("Evil");
  }

  if (mark?.leader) {
    parts.push("leader");
  }

  if (mark?.chosen && status !== "chosen") {
    parts.push("on the team");
  }

  if (status) {
    parts.push(STATUS[status].label.toLowerCase());
  }

  if (mark?.hurry) {
    parts.push("time running out");
  }

  if (mark?.role) {
    parts.push(roleLabel(mark.role));
  }

  if (mark?.blocked) {
    parts.push(mark.blocked);
  }

  return parts.join(", ");
}

function statusOf(
  player: TablePlayer,
  mark?: SeatMark,
): SeatStatus | undefined {
  return mark?.status ?? (player.connected ? undefined : "away");
}

function TagBody({
  player,
  mark,
  name,
}: {
  player: TablePlayer;
  mark?: SeatMark;
  name: string;
}) {
  const status = statusOf(player, mark);
  const shown = status ? STATUS[status] : null;

  return (
    <>
      {mark?.leader ? (
        <IconCrown size={14} className="text-accent shrink-0" />
      ) : null}
      {mark?.chosen && status !== "chosen" ? (
        <IconStar size={13} className="text-accent shrink-0" />
      ) : null}
      <span
        className={
          mark?.evil ? "text-evil min-w-0 truncate" : "min-w-0 truncate"
        }
        data-known-evil={mark?.evil ? "" : undefined}
      >
        {mark?.evil ? (
          <IconDagger size={13} className="mr-0.5 inline align-[-2px]" />
        ) : null}
        {name}
      </span>
      {player.isYou ? <span className="sl-name-tag__you">You</span> : null}
      {mark?.lady ? (
        <span
          className="sl-lady-tag"
          data-lady-tag=""
          data-motion={mark.lady === "still" ? undefined : mark.lady}
        >
          <IconMirror size={13} />
          Lady
        </span>
      ) : null}
      {shown ? (
        <span
          key={status}
          className={`sl-seat-tag__status ${shown.tone}`}
          data-status={status}
        >
          <shown.icon size={13} />
          <span className="text-ink">{shown.label}</span>
        </span>
      ) : null}
      {mark?.hurry ? (
        <IconHourglass size={13} className="sl-seat-hurry" />
      ) : null}
      {mark?.role ? <RoleChip role={mark.role} /> : null}
    </>
  );
}

const SHORT_ROLE: Partial<Record<Role, string>> = {
  servant: "Servant",
  minion: "Minion",
};

function RoleChip({ role }: { role: Role }) {
  const good = ROLES[role].alignment === "good";

  return (
    <span
      className={`sl-seat-tag__status ${good ? "text-good" : "text-evil"}`}
      data-role={good ? "good" : "evil"}
    >
      {good ? <IconShield size={13} /> : <IconDagger size={13} />}
      <span className="text-ink">
        {SHORT_ROLE[role] ?? ROLES[role].name} · {good ? "Good" : "Evil"}
      </span>
    </span>
  );
}

export function StageTags({
  players,
  marks,
  evilIds,
  pickable = false,
  onPick,
  listed = false,
}: {
  players: ReadonlyArray<TablePlayer>;
  marks?: Readonly<Record<string, SeatMark>>;
  evilIds?: ReadonlySet<string>;
  pickable?: boolean;
  onPick?: (id: string) => void;
  listed?: boolean;
}) {
  const layer = useRef<HTMLDivElement>(null);

  useTagLayer(layer);
  const cuts = cutNames({ players });

  return (
    <div ref={layer} className="sl-stage-tags">
      {players.map((player) => {
        const mark = evilIds?.has(player.id)
          ? { ...marks?.[player.id], evil: true }
          : marks?.[player.id];
        const className = `sl-name-tag sl-seat-tag absolute top-0 left-0 opacity-0 ${mark?.chosen ? "sl-seat-tag--chosen" : ""}`;

        return pickable ? (
          <button
            key={player.id}
            type="button"
            data-tag={player.id}
            aria-pressed={mark?.blocked ? undefined : (mark?.chosen ?? false)}
            aria-disabled={mark?.blocked ? true : undefined}
            aria-label={tagLabel(player, mark)}
            aria-hidden={listed ? true : undefined}
            tabIndex={listed ? -1 : undefined}
            onClick={() => {
              if (!mark?.blocked) {
                onPick?.(player.id);
              }
            }}
            className={`${className} sl-seat-tag--pick`}
          >
            <TagBody
              player={player}
              mark={mark}
              name={cuts.get(player.name) ?? player.name}
            />
          </button>
        ) : (
          <div
            key={player.id}
            data-tag={player.id}
            data-status={statusOf(player, mark)}
            className={className}
          >
            <span className="sr-only">{tagLabel(player, mark)}</span>
            <span aria-hidden="true" className="contents">
              <TagBody
                player={player}
                mark={mark}
                name={cuts.get(player.name) ?? player.name}
              />
            </span>
          </div>
        );
      })}
    </div>
  );
}
