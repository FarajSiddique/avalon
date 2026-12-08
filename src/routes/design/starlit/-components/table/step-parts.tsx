import {
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { noSnapshot, noSubscription } from "@/client/no-subscription";
import { play, type CueHandle, type CueName } from "@/client/sound";
import { designPaths, type TableStep } from "@/design/directions";
import type { TeamDraft } from "@/design/use-team-draft";
import type { PlayerId } from "@/shared/views";
import { IconArrowRight } from "@/components/ui/icons";
import { SoundLink } from "../sound-link";

const paths = designPaths();

export function useOpeningCues(
  cues: ReadonlyArray<{ cue: CueName; at: number }>,
): RefObject<Array<CueHandle>> {
  const handles = useRef<Array<CueHandle>>([]);
  const [playCues] = useState(() => () => {
    handles.current = cues.map(({ cue, at }) =>
      play(cue, { delay: at / 1000 }),
    );

    return () => handles.current.forEach((handle) => handle.stop());
  });

  useSyncExternalStore(playCues, noSnapshot, noSnapshot);

  return handles;
}

class Timeline {
  readonly marks: ReadonlyArray<number>;
  reached = -1;

  constructor(marks: ReadonlyArray<number>) {
    this.marks = marks;
  }

  subscribe = (change: () => void): (() => void) => {
    const timers = this.marks.map((at) =>
      window.setTimeout(() => {
        this.reached = Math.max(this.reached, at);
        change();
      }, at),
    );

    return () => timers.forEach((timer) => window.clearTimeout(timer));
  };

  read = (): number => this.reached;
}

export function useTimeline(
  marks: ReadonlyArray<number>,
  running: boolean,
): number {
  const [timeline] = useState(() => new Timeline(marks));

  return useSyncExternalStore(
    running ? timeline.subscribe : noSubscription,
    timeline.read,
    timeline.read,
  );
}

export function ContinueLink({
  to,
  children,
  cue = "tap",
  wake = false,
}: {
  to: TableStep;
  children: ReactNode;
  cue?: CueName;
  wake?: boolean;
}) {
  return (
    <SoundLink
      href={paths.table(to)}
      cue={cue}
      className={`sl-btn sl-btn--primary w-full ${wake ? "sl-wake sl-seq" : ""}`}
    >
      {children}
      <IconArrowRight size={18} />
    </SoundLink>
  );
}

export function Count({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className="text-center text-base font-bold"
    >
      {children}
    </p>
  );
}

export function pickWithSound(
  draft: TeamDraft,
  teamSize: number,
): (id: PlayerId) => void {
  return (id) => {
    const count = draft.draftIds.length;

    if (draft.isPicked(id)) {
      play("unpick");
    } else if (count < teamSize) {
      play("pick", { index: count });

      if (count + 1 === teamSize) {
        play("team-complete", { delay: 0.2 });
      }
    }

    draft.toggle(id);
  };
}
