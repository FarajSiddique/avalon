import { useRef } from "react";
import type { GameView } from "@/shared/views";
import {
  useStagePlay,
  useStagePlayers,
  useStageSlot,
  useTagLayer,
} from "@/components/stage/stage-context";
import type { TablePlay } from "@/components/three/types";
import { useTablePlayers } from "./use-table-players";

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
 */
export function HoldingPanel({ view }: { view: GameView }) {
  const focus = useRef<HTMLDivElement>(null);

  const noTags = useRef<HTMLDivElement>(null);

  useStagePlayers(useTablePlayers(view));
  useTagLayer(noTags);
  useStageSlot({ mode: "table", reveal: "whole", fade: 0 }, focus);
  useStagePlay(QUIET_TABLE);

  return (
    <main
      className="relative z-10 flex h-[calc(100dvh-2.75rem)] flex-col justify-end p-4 lg:items-end lg:justify-center lg:p-6"
      data-holding=""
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
        <p className="sl-eyebrow">The game goes on</p>
        <p role="status" className="mt-2 text-lg leading-snug">
          This part of the game isn&rsquo;t ready yet. The next update finishes
          it.
        </p>
      </section>
    </main>
  );
}
