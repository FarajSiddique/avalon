import { useRef } from "react";
import {
  useStagePlay,
  useStageSlot,
  useTagLayer,
} from "@/components/stage/stage-context";
import type { TablePlay } from "@/components/three/types";

const QUIET_TABLE: TablePlay = {
  shot: "table",
  leaderId: null,
  teamIds: [],
  cards: null,
  cardsShown: 0,
};

export function LadyFallback() {
  const focus = useRef<HTMLDivElement>(null);
  const noTags = useRef<HTMLDivElement>(null);

  useTagLayer(noTags);
  useStageSlot({ mode: "table", reveal: "whole", fade: 0 }, focus);
  useStagePlay(QUIET_TABLE);

  return (
    <main
      className="relative z-10 flex h-[calc(100dvh-2.75rem)] flex-col justify-end p-4 lg:items-end lg:justify-center lg:p-6"
      data-step="lady"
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
        <h1 className="font-display text-2xl leading-tight font-medium">
          The game goes on
        </h1>
        <p className="mt-1 text-base leading-snug">
          This part of the game isn&rsquo;t ready yet. The next update finishes
          it.
        </p>
      </section>
    </main>
  );
}
