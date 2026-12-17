import { useId, type KeyboardEvent, type ReactNode } from "react";
import {
  BODY_LABELS,
  CLOAK_LABELS,
  CLOAK_TOKENS,
  EMBLEM_LABELS,
  HEADWEAR_LABELS,
  SKIN_LABELS,
  SKIN_TOKENS,
} from "@/client/avatar";
import { cssVars } from "@/client/css-vars";
import {
  BODIES,
  CLOAKS,
  EMBLEMS,
  FANTASY_SKINS,
  HEADWEAR,
  NATURAL_SKINS,
  type Avatar,
  type Skin,
} from "@/shared/avatar";
import { IconCheck } from "@/components/ui/icons";
import { LookIcon } from "./look-icon";
import { LOOK_PARTS, PART_LABELS, nextPart, type LookPart } from "./look-parts";
import { LookScroller } from "./look-scroller";

export type PickLook = <K extends LookPart>(part: K, item: Avatar[K]) => void;

export function AvatarMaker({
  value: look,
  onPick,
  part,
  onPart,
  wide,
}: {
  value: Avatar;
  onPick: PickLook;
  part: LookPart;
  onPart: (part: LookPart) => void;
  wide: boolean;
}) {
  const id = useId();
  const tabId = (p: LookPart) => `${id}-tab-${p}`;

  const group = (p: LookPart) => {
    switch (p) {
      case "skin":
        return (
          <div role="group" aria-label="Skin" className="sl-look-skins">
            <SkinRow
              title="Natural skin"
              skins={NATURAL_SKINS}
              look={look}
              onPick={onPick}
            />
            <SkinRow
              title="Fantasy skin"
              skins={FANTASY_SKINS}
              look={look}
              onPick={onPick}
            />
          </div>
        );
      case "headwear":
        return (
          <Group title="Headwear" value={HEADWEAR_LABELS[look.headwear]}>
            <LookScroller chosen={`headwear:${look.headwear}`} name="headwear">
              {HEADWEAR.map((item) => (
                <Option
                  key={item}
                  id={`headwear:${item}`}
                  chosen={look.headwear === item}
                  onPick={() => onPick("headwear", item)}
                  className="sl-look-tile"
                >
                  <LookIcon name={item} size={26} />
                  <span>{HEADWEAR_LABELS[item]}</span>
                </Option>
              ))}
            </LookScroller>
          </Group>
        );
      case "cloak":
        return (
          <Group title="Cloak" value={CLOAK_LABELS[look.cloak]}>
            <div className="sl-look-cloth">
              {CLOAKS.map((item) => (
                <Swatch
                  key={item}
                  id={`cloak:${item}`}
                  chosen={look.cloak === item}
                  onPick={() => onPick("cloak", item)}
                  token={CLOAK_TOKENS[item]}
                  label={CLOAK_LABELS[item]}
                  named
                />
              ))}
            </div>
          </Group>
        );
      case "emblem":
        return (
          <Group title="Emblem" value={EMBLEM_LABELS[look.emblem]}>
            <div className="sl-look-tiles">
              {EMBLEMS.map((item) => (
                <Option
                  key={item}
                  id={`emblem:${item}`}
                  chosen={look.emblem === item}
                  onPick={() => onPick("emblem", item)}
                  className="sl-look-tile"
                >
                  <LookIcon name={item} size={26} />
                  <span>{EMBLEM_LABELS[item]}</span>
                </Option>
              ))}
            </div>
          </Group>
        );
      case "body":
        return (
          <Group title="Body" value={BODY_LABELS[look.body]}>
            <div className="sl-look-bodies">
              {BODIES.map((item) => (
                <Option
                  key={item}
                  id={`body:${item}`}
                  chosen={look.body === item}
                  onPick={() => onPick("body", item)}
                  className="sl-look-tile sl-look-tile--text"
                >
                  <span>{BODY_LABELS[item]}</span>
                </Option>
              ))}
            </div>
          </Group>
        );
    }
  };

  if (wide) {
    return (
      <div className="sl-look-groups">
        {LOOK_PARTS.map((p) => (
          <div key={p} className="sl-look-part" data-part={p}>
            {group(p)}
          </div>
        ))}
      </div>
    );
  }

  const moveTab = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = nextPart(part, event.key);

    if (next) {
      event.preventDefault();
      onPart(next);
      document.getElementById(tabId(next))?.focus();
    }
  };

  return (
    <>
      <div
        role="tablist"
        aria-label="Part of your look"
        className="sl-look-tabs"
        onKeyDown={moveTab}
      >
        {LOOK_PARTS.map((p) => (
          <button
            key={p}
            id={tabId(p)}
            type="button"
            role="tab"
            aria-selected={p === part}
            aria-controls={`${id}-panel`}
            tabIndex={p === part ? 0 : -1}
            className="sl-look-tab"
            onClick={() => onPart(p)}
          >
            <LookIcon name={p} />
            {PART_LABELS[p]}
          </button>
        ))}
      </div>
      <div
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={tabId(part)}
        className="sl-look-panel"
        data-part={part}
      >
        {group(part)}
      </div>
    </>
  );
}

function SkinRow({
  title,
  skins,
  look,
  onPick,
}: {
  title: string;
  skins: ReadonlyArray<Skin>;
  look: Avatar;
  onPick: PickLook;
}) {
  return (
    <Group
      title={title}
      value={skins.includes(look.skin) ? SKIN_LABELS[look.skin] : ""}
    >
      <div className="sl-look-swatches">
        {skins.map((item) => (
          <Swatch
            key={item}
            id={`skin:${item}`}
            chosen={look.skin === item}
            onPick={() => onPick("skin", item)}
            token={SKIN_TOKENS[item]}
            label={SKIN_LABELS[item]}
          />
        ))}
      </div>
    </Group>
  );
}

function Group({
  title,
  value,
  children,
}: {
  title: string;
  value: string;
  children: ReactNode;
}) {
  const titleId = useId();

  return (
    <div role="group" aria-labelledby={titleId} className="sl-look-group">
      <p className="sl-look-group__legend">
        <span id={titleId}>{title}</span>
        <span className="sl-look-group__value">{value}</span>
      </p>
      {children}
    </div>
  );
}

function Option({
  id,
  chosen,
  onPick,
  className,
  children,
}: {
  id: string;
  chosen: boolean;
  onPick: () => void;
  className: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      data-look={id}
      onClick={onPick}
      className={className}
    >
      {children}
      {chosen ? (
        <span className="sl-look-tick" aria-hidden="true">
          <IconCheck size={11} />
        </span>
      ) : null}
    </button>
  );
}

function Swatch({
  id,
  chosen,
  onPick,
  token,
  label,
  named = false,
}: {
  id: string;
  chosen: boolean;
  onPick: () => void;
  token: string;
  label: string;
  named?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      data-look={id}
      title={label}
      onClick={onPick}
      className="sl-look-swatch"
    >
      <span
        className="sl-look-swatch__dot"
        style={cssVars({ "--look-swatch": `var(${token})` })}
      >
        {chosen ? (
          <span className="sl-look-swatch__tick" aria-hidden="true">
            <IconCheck size={13} />
          </span>
        ) : null}
      </span>
      <span
        className={
          named
            ? "sl-look-swatch__name lg:sr-only"
            : "sl-look-swatch__name sr-only"
        }
      >
        {label}
      </span>
    </button>
  );
}
