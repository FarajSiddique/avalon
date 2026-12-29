import { IconDoor } from "@/components/ui/icons";

export function EndGameButton({
  onPress,
  className = "",
}: {
  onPress: () => void;
  className?: string;
}) {
  return (
    <div className={`border-line flex justify-center border-t ${className}`}>
      <button
        type="button"
        className="sl-plain gap-2"
        aria-haspopup="dialog"
        data-end-game=""
        onPointerDown={(event) => event.stopPropagation()}
        onClick={onPress}
      >
        <IconDoor size={18} />
        End game
      </button>
    </div>
  );
}
