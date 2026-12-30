import { ROLES } from "@/shared/roles";
import type { GameView } from "@/shared/views";
import { AlignmentTag } from "@/components/lobby/alignment-tag";
import {
  Constellation,
  constellationFor,
} from "@/components/art/constellation";
import { playerNames } from "@/components/lobby/names";
import { roleTip } from "./role-tip";
import { knownNames, nameSeparator } from "./known-names";

interface KnowledgeText {
  title: string;
  names: Array<string> | null;
  nameTone: string;
  note: string | null;
}

function describeKnowledge(view: GameView): KnowledgeText {
  const { knowledge } = view.you;
  const inPlay = view.settings.optionalRoles;

  switch (knowledge.kind) {
    case "merlin":
      return {
        title: "These players are Evil",
        names: playerNames(view, knowledge.evilIds),
        nameTone: "var(--evil)",
        note: inPlay.includes("mordred")
          ? "Mordred is in this game and stays hidden from you."
          : null,
      };
    case "evil":
      return {
        title: "Your fellow Evil players",
        names: playerNames(view, knowledge.allyIds),
        nameTone: "var(--evil)",
        note: inPlay.includes("oberon")
          ? "Oberon is in this game. You do not know who he is."
          : null,
      };
    case "percival":
      if (!inPlay.includes("morgana")) {
        return {
          title: "This is Merlin",
          names: playerNames(view, knowledge.merlinCandidateIds),
          nameTone: "var(--ink)",
          note: "Morgana is not in this game, so you know for certain.",
        };
      }

      return {
        title: "One of these is Merlin",
        names: playerNames(view, knowledge.merlinCandidateIds),
        nameTone: "var(--ink)",
        note: "The other is Morgana. You cannot tell them apart.",
      };
    case "none":
      return {
        title: "You know no one",
        names: null,
        nameTone: "var(--ink)",
        note: null,
      };
  }
}

function describeRole(view: GameView): string {
  return view.you.role === "percival" &&
    !view.settings.optionalRoles.includes("morgana")
    ? "You see Merlin's true face."
    : ROLES[view.you.role].summary;
}

export function RoleFace({
  view,
  compact = false,
}: {
  view: GameView;
  compact?: boolean;
}) {
  const role = ROLES[view.you.role];
  const { alignment } = view.you;
  const knowledge = describeKnowledge(view);
  const tip = roleTip(view);
  const figure = constellationFor(view.you.role, alignment);
  const tone = alignment === "good" ? "var(--good)" : "var(--evil)";

  return (
    <>
      <Constellation
        figure={figure}
        color={tone}
        className={
          compact
            ? "card-short:hidden h-[4rem] w-auto"
            : "h-[4rem] w-auto lg:h-[10rem]"
        }
      />
      <span className="text-ink-muted card-short:hidden block text-[0.8125rem] font-extrabold tracking-[0.14em] uppercase">
        {figure.name}
      </span>
      <span className="card-short:flex card-short:flex-wrap card-short:items-center card-short:justify-center card-short:gap-x-2 block">
        <span
          className={
            compact
              ? "font-display text-ink card-short:text-[1.5rem] card-tiny:text-[1.25rem] mt-1 block text-[2rem] leading-none font-medium"
              : "font-display text-ink mt-1 block text-[2.5rem] leading-none font-medium lg:mt-3 lg:text-[3.25rem]"
          }
        >
          <span className="sr-only">You are </span>
          {role.name}
        </span>
        <span className="card-short:mt-1 mt-2.5 block">
          <AlignmentTag alignment={alignment} size="lg" />
        </span>
      </span>
      <span
        className={
          compact
            ? "text-ink card-tiny:hidden mt-2 mb-3 block text-base leading-snug"
            : "text-ink mt-2 mb-3 block text-base leading-snug lg:mt-2.5 lg:text-[1.0625rem]"
        }
      >
        {describeRole(view)}
      </span>
      <span className="sl-knowledge card-tiny:mt-2 card-short:py-2 mt-auto">
        <span className="text-ink-muted block text-base font-bold">
          {knowledge.title}
        </span>
        {knowledge.names && knowledge.names.length > 0 ? (
          <span
            className={
              compact
                ? "font-display block text-[1.375rem] leading-tight font-medium"
                : "font-display block text-[1.375rem] leading-[1.15] font-medium lg:text-[1.625rem] lg:leading-tight"
            }
            style={{ color: knowledge.nameTone }}
          >
            {knownNames(knowledge.names).map((name, index, all) => (
              <span
                key={name.full}
                data-known-name=""
                title={name.full}
                className="block truncate"
              >
                {name.shown === name.full ? (
                  name.full
                ) : (
                  <>
                    <span aria-hidden="true">{name.shown}</span>
                    <span className="sr-only">{name.full}</span>
                  </>
                )}
                <span className="sr-only">
                  {nameSeparator(index, all.length)}
                </span>
              </span>
            ))}
          </span>
        ) : null}
        <span
          className={`text-ink mt-1 block text-base leading-snug ${
            knowledge.names && !knowledge.note ? "card-tiny:hidden" : ""
          }`}
        >
          {knowledge.note ?? role.knowledge}
        </span>
      </span>
      {tip ? (
        <span
          className="text-ink card-tiny:mt-1 mt-2 block text-base leading-snug font-bold"
          data-role-tip=""
        >
          {tip}
        </span>
      ) : null}
    </>
  );
}
