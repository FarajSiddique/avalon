import { useRef, type ReactNode } from "react";
import {
  IconApprove,
  IconCheck,
  IconCrown,
  IconMoon,
  IconReject,
  IconRing,
  IconStar,
} from "@/components/ui/icons";
import type { TablePlayer } from "@/components/three/types";
import "@/components/table/table-stage.css";
import { useTagLayer } from "@/components/stage/stage-context";

type SeatStatus =
  | "chosen"
  | "voted"
  | "waiting"
  | "approve"
  | "reject"
  | "played"
  | "choosing"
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
  away: { label: "Away", tone: "text-ink-muted", icon: IconMoon },
};

export interface SeatMark {
  status?: SeatStatus;
  leader?: boolean;
  chosen?: boolean;
}

function tagLabel(player: TablePlayer, mark?: SeatMark): string {
  const status = statusOf(player, mark);
  const parts = [player.isYou ? `${player.name} (you)` : player.name];

  if (mark?.leader) {
    parts.push("leader");
  }

  if (mark?.chosen && status !== "chosen") {
    parts.push("on the team");
  }

  if (status) {
    parts.push(STATUS[status].label.toLowerCase());
  }

  return parts.join(", ");
}

function statusOf(
  player: TablePlayer,
  mark?: SeatMark,
): SeatStatus | undefined {
  return mark?.status ?? (player.connected ? undefined : "away");
}

function TagBody({ player, mark }: { player: TablePlayer; mark?: SeatMark }) {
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
      <span className="min-w-0 truncate">{player.name}</span>
      {player.isYou ? <span className="sl-name-tag__you">You</span> : null}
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
    </>
  );
}

export function StageTags({
  players,
  marks,
  pickable = false,
  onPick,
}: {
  players: ReadonlyArray<TablePlayer>;
  marks?: Readonly<Record<string, SeatMark>>;
  pickable?: boolean;
  onPick?: (id: string) => void;
}) {
  const layer = useRef<HTMLDivElement>(null);

  useTagLayer(layer);

  return (
    <div ref={layer} className="sl-stage-tags">
      {players.map((player) => {
        const mark = marks?.[player.id];
        const className = `sl-name-tag sl-seat-tag absolute top-0 left-0 opacity-0 ${mark?.chosen ? "sl-seat-tag--chosen" : ""}`;

        return pickable ? (
          <button
            key={player.id}
            type="button"
            data-tag={player.id}
            aria-pressed={mark?.chosen ?? false}
            aria-label={tagLabel(player, mark)}
            onClick={() => onPick?.(player.id)}
            className={`${className} sl-seat-tag--pick`}
          >
            <TagBody player={player} mark={mark} />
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
              <TagBody player={player} mark={mark} />
            </span>
          </div>
        );
      })}
    </div>
  );
}
