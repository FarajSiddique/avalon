import { IconDagger, IconShield } from "@/components/ui/icons";
import type { Alignment } from "@/shared/roles";

export function SideHead({ alignment }: { alignment: Alignment }) {
  const good = alignment === "good";
  const Shape = good ? IconShield : IconDagger;

  return (
    <span
      className={`flex flex-wrap items-center justify-center gap-x-1.5 ${good ? "text-good" : "text-evil"}`}
    >
      <Shape size={16} />
      {good ? "Good" : "Evil"}
    </span>
  );
}
