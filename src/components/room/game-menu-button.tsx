import { IconMenu } from "@/components/ui/icons";
import "./game-menu.css";

export function GameMenuButton({
  open,
  controller,
  onPress,
}: {
  open: boolean;
  controller: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      className="sl-menu-button"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label="Menu"
      data-game-menu={controller ? "controller" : "table"}
      onClick={onPress}
    >
      <IconMenu size={22} />
      <span className="sl-menu-button__word">Menu</span>
    </button>
  );
}
