import type { Alignment } from "@/shared/roles";
import { IconDagger, IconShield } from "@/components/ui/icons";
import { alignmentWord, answerSentence } from "./lady-words";

export function LadyAnswerFace({
  name,
  alignment,
}: {
  name: string;
  alignment: Alignment;
}) {
  const Shape = alignment === "good" ? IconShield : IconDagger;

  return (
    <span className="sl-lady-face" data-lady-answer="">
      <span className="sl-lady-pill">
        <Shape size={20} />
        {alignmentWord(alignment)}
      </span>
      <span className="font-display text-2xl leading-tight font-medium">
        {answerSentence(name, alignment)}
      </span>
    </span>
  );
}
