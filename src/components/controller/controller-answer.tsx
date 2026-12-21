import type { GameView } from "@/shared/views";
import { IconArrowRight } from "@/components/ui/icons";
import { LadyAnswerCard } from "@/components/table/lady-answer-card";
import type { LadyAnswer } from "./controller-hold";

export function ControllerAnswer({
  view,
  answer,
  onDone,
}: {
  view: GameView;
  answer: LadyAnswer;
  onDone: () => void;
}) {
  return (
    <>
      <LadyAnswerCard
        view={view}
        targetId={answer.targetId}
        alignment={answer.alignment}
      />
      <button
        type="button"
        className="sl-btn sl-btn--primary w-full"
        onClick={onDone}
      >
        Continue
        <IconArrowRight size={18} />
      </button>
    </>
  );
}
