import type { ComponentType } from "react";
import {
  IconApprove,
  IconCrackedMoon,
  IconDagger,
  IconHourglass,
  IconReject,
  IconShield,
  IconSun,
} from "@/components/ui/icons";
import type { ResultLine, ResultTone } from "./controller-hold";

const SHAPES: Record<ResultTone, ComponentType<{ size?: number }>> = {
  approve: IconApprove,
  reject: IconReject,
  success: IconSun,
  fail: IconCrackedMoon,
  lead: IconHourglass,
  good: IconShield,
  evil: IconDagger,
};

const TINTS: Record<ResultTone, string> = {
  approve: "text-success",
  reject: "text-fail",
  success: "text-success",
  fail: "text-fail",
  lead: "text-accent",
  good: "text-good",
  evil: "text-evil",
};

export function ControllerResult({ line }: { line: ResultLine }) {
  const Shape = SHAPES[line.tone];

  return (
    <p
      role="status"
      className="sl-panel flex items-center gap-3 px-4 py-3 text-[1.1875rem] leading-snug font-bold"
      data-result-line={line.tone}
    >
      <span className={`flex-none ${TINTS[line.tone]}`}>
        <Shape size={24} />
      </span>
      <span>{line.text}</span>
    </p>
  );
}
