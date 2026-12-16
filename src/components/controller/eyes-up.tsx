import { IconScreen } from "@/components/ui/icons";
import { EYES_UP } from "./controller-words";

export function EyesUp({ line }: { line?: string }) {
  return (
    <div
      className="flex flex-col items-center gap-3 py-4 text-center"
      data-eyes-up=""
    >
      <IconScreen size={44} className="text-accent" />
      <h1 className="font-display text-[1.75rem] leading-tight font-medium">
        {EYES_UP}
      </h1>
      {line ? (
        <p className="text-ink-muted text-[1.0625rem] leading-snug">{line}</p>
      ) : null}
    </div>
  );
}
