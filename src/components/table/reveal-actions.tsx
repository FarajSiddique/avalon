import { IconArrowRight } from "@/components/ui/icons";
import type { CardReveal, TableReveal } from "./use-table-reveal";

type Layer = Pick<
  CardReveal | TableReveal,
  "auto" | "moving" | "skip" | "close"
>;

function SkipButton({ layer }: { layer: Layer }) {
  return (
    <button
      type="button"
      className="sl-btn sl-btn--ghost w-full"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={layer.moving ? layer.skip : layer.close}
    >
      Skip
    </button>
  );
}

function ContinueButton({ layer }: { layer: Layer }) {
  return (
    <button
      type="button"
      className="sl-btn sl-btn--primary w-full"
      onClick={layer.close}
    >
      Continue
      <IconArrowRight size={18} />
    </button>
  );
}

export function RevealActions({ layer }: { layer: Layer }) {
  if (layer.auto) {
    return <SkipButton layer={layer} />;
  }

  return (
    <>
      {layer.moving ? <SkipButton layer={layer} /> : null}
      <ContinueButton layer={layer} />
    </>
  );
}

export function RevealAction({ layer }: { layer: Layer }) {
  return layer.auto ? (
    <SkipButton layer={layer} />
  ) : (
    <ContinueButton layer={layer} />
  );
}
