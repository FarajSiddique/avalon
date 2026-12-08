import { IconStar } from "@/components/ui/icons";

/**
 * The moment after playing: both cards turn face down together, slide into
 * one, and that one card goes up to the fire. Both cards do the same thing,
 * so the motion does not say which was played. Decorative only.
 */
export function PlayedCards() {
  return (
    <span className="sl-cardfly" aria-hidden="true">
      <span className="sl-cardfly__card sl-cardfly__card--left sl-seq">
        <IconStar size={30} />
      </span>
      <span className="sl-cardfly__card sl-cardfly__card--right sl-seq">
        <IconStar size={30} />
      </span>
    </span>
  );
}
