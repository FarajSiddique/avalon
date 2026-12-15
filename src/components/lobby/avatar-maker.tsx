import type { ReactNode } from "react";
import {
  BODY_LABELS,
  CLOAK_LABELS,
  EMBLEM_LABELS,
  HEADWEAR_LABELS,
  SKIN_LABELS,
} from "@/client/avatar";
import {
  BODIES,
  CLOAKS,
  EMBLEMS,
  HEADWEAR,
  SKINS,
  type Avatar,
  type Emblem,
} from "@/shared/avatar";
import { sparklePath } from "@/components/art/seeded";
import { IconCheck, IconMoon, IconSun } from "@/components/ui/icons";
import { LookThumb } from "./look-thumb";

type Part = Exclude<keyof Avatar, "emblem">;

export function AvatarMaker({
  value: look,
  onChange,
}: {
  value: Avatar;
  onChange: (next: Avatar) => void;
}) {
  const choose = (change: Partial<Avatar>) => onChange({ ...look, ...change });

  const pictured = <K extends Part>(
    part: K,
    items: ReadonlyArray<Avatar[K]>,
    labels: Record<Avatar[K], string>,
  ) =>
    items.map((item) => (
      <Option
        key={item}
        id={`${part}:${item}`}
        chosen={look[part] === item}
        onPick={() => choose({ [part]: item })}
      >
        <LookThumb look={{ ...look, [part]: item }} />
        <span className="sl-look-option__label">{labels[item]}</span>
      </Option>
    ));

  return (
    <div className="sl-look-groups">
      <Group label="Body" value={BODY_LABELS[look.body]} kind="row">
        {pictured("body", BODIES, BODY_LABELS)}
      </Group>
      <Group label="Skin" value={SKIN_LABELS[look.skin]} kind="tiles">
        {pictured("skin", SKINS, SKIN_LABELS)}
      </Group>
      <Group
        label="Headwear"
        value={HEADWEAR_LABELS[look.headwear]}
        kind="tiles"
      >
        {pictured("headwear", HEADWEAR, HEADWEAR_LABELS)}
      </Group>
      <Group label="Cloak" value={CLOAK_LABELS[look.cloak]} kind="tiles">
        {pictured("cloak", CLOAKS, CLOAK_LABELS)}
      </Group>
      <Group label="Emblem" value={EMBLEM_LABELS[look.emblem]} kind="row">
        {EMBLEMS.map((emblem) => (
          <Option
            key={emblem}
            id={`emblem:${emblem}`}
            chosen={look.emblem === emblem}
            onPick={() => choose({ emblem })}
          >
            <span className="sl-look-option__icon">
              <EmblemIcon emblem={emblem} />
            </span>
            <span className="sl-look-option__label">
              {EMBLEM_LABELS[emblem]}
            </span>
          </Option>
        ))}
      </Group>
    </div>
  );
}

function Option({
  id,
  chosen,
  onPick,
  children,
}: {
  id: string;
  chosen: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      data-look={id}
      onClick={onPick}
      className="sl-look-option"
    >
      {children}
      {chosen ? <SwatchCheck /> : null}
    </button>
  );
}

function SwatchCheck() {
  return (
    <span className="sl-look-option__tick" aria-hidden="true">
      <IconCheck size={12} />
    </span>
  );
}

function Group({
  label,
  value,
  kind,
  children,
}: {
  label: string;
  value: string;
  kind: "row" | "tiles";
  children: ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="sl-look-group">
      <p className="sl-look-group__legend">
        <span>{label}</span>
        <span className="sl-look-group__value">{value}</span>
      </p>
      <div className={`sl-look-grid sl-look-grid--${kind}`}>{children}</div>
    </div>
  );
}

function EmblemIcon({ emblem }: { emblem: Emblem }) {
  switch (emblem) {
    case "moon":
      return <IconMoon size={20} />;
    case "sun":
      return <IconSun size={20} />;
    default:
      return (
        <svg viewBox="-12 -12 24 24" width={20} height={20} aria-hidden="true">
          {emblem === "star" ? (
            <path d={sparklePath(11)} fill="currentColor" />
          ) : emblem === "leaf" ? (
            <path
              d="M-8 8C-9 -4 0 -9 9 -9C9 0 4 9 -8 8ZM-8 8L3 -3"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
            />
          ) : (
            <path
              d="M-4 -6A4 4 0 1 0 -4 2A4 4 0 1 0 -4 -6M-1 0L9 10M5 6L8 3M7 8L9 6"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
            />
          )}
        </svg>
      );
  }
}
