import { IconStar } from "@/components/ui/icons";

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
