import { useMemo, useRef } from "react";
import type { GameView } from "@/shared/views";
import {
  useStagePlay,
  useStagePlayers,
  useStageSlot,
  useTagLayer,
} from "@/components/stage/stage-context";
import type { TablePlay } from "@/components/three/types";
import { IconArrowRight } from "@/components/ui/icons";
import { useTablePlayers } from "./use-table-players";
import { cardsFromKey, cardsKey } from "./quest-cards";
import { QuestRevealCard } from "./quest-reveal-card";
import type { TableReveal } from "./use-table-reveal";
import { VoteRevealCard } from "./vote-reveal-card";

const QUIET_TABLE: TablePlay = {
  shot: "table",
  leaderId: null,
  teamIds: [],
  cards: null,
  cardsShown: 0,
};

/**
 * The phases Phase 3 does not draw yet (the Lady of the Lake, the
 * assassination and the end of the game). The same words for every viewer,
 * with no seat, role or name, so it gives nothing away while it stands in.
 * The figures stay at the table. Its tag layer is empty, so the stage draws
 * no name over any head.
 *
 * A vote or quest that ends the game (the fifth rejection, the third
 * result) or hands it on (to the Lady) shows its reveal card here first,
 * until Continue. A quest's cards turn on the table meanwhile, with no
 * crown or team: nobody's seat is lit.
 */
export function HoldingPanel({
  view,
  reveal = null,
}: {
  view: GameView;
  reveal?: TableReveal | null;
}) {
  const focus = useRef<HTMLDivElement>(null);

  const noTags = useRef<HTMLDivElement>(null);
  const cards = cardsKey(reveal?.kind === "quest" ? reveal.cards : null);
  const cardsShown = reveal?.kind === "quest" ? reveal.shown : 0;
  const cardsSettled = reveal?.kind === "quest" && reveal.settled;
  const skipped = reveal?.skipped ?? false;
  const scene = useMemo<TablePlay>(
    () =>
      cards
        ? {
            ...QUIET_TABLE,
            shot: "cards",
            cards: cardsFromKey(cards),
            cardsShown,
            cardsSettled,
            skipped,
          }
        : QUIET_TABLE,
    [cards, cardsShown, cardsSettled, skipped],
  );

  useStagePlayers(useTablePlayers(view));
  useTagLayer(noTags);
  useStageSlot({ mode: "table", reveal: "whole", fade: 0 }, focus);
  useStagePlay(scene);

  return (
    <main
      className="relative z-10 flex h-[calc(100dvh-2.75rem)] flex-col justify-end p-4 lg:items-end lg:justify-center lg:p-6"
      data-holding=""
      data-skip={reveal && !reveal.moving ? "true" : undefined}
      onPointerDown={reveal?.moving ? reveal.skip : undefined}
    >
      <div ref={noTags} className="sl-stage-tags" aria-hidden="true" />
      <div
        ref={focus}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 bottom-48 lg:right-[28rem] lg:bottom-0"
      />
      <section
        aria-label="The game"
        className="sl-panel sl-rise sl-seq relative w-full p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] lg:w-[26rem]"
      >
        {reveal ? (
          <>
            {reveal.kind === "vote" ? (
              <VoteRevealCard view={view} reveal={reveal} />
            ) : (
              <QuestRevealCard view={view} reveal={reveal} />
            )}
            <div className="mt-4 flex flex-col gap-2.5">
              {reveal.moving ? (
                <button
                  type="button"
                  className="sl-btn sl-btn--ghost w-full"
                  onClick={reveal.skip}
                >
                  Skip
                </button>
              ) : null}
              <button
                type="button"
                className="sl-btn sl-btn--primary w-full"
                onClick={reveal.close}
              >
                Continue
                <IconArrowRight size={18} />
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="sl-eyebrow">The game goes on</p>
            <p role="status" className="mt-2 text-lg leading-snug">
              This part of the game isn&rsquo;t ready yet. The next update
              finishes it.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
