import { useCallback, useId } from "react";
import { useTableHere } from "@/client/table-here";
import { TableHereSwitch } from "@/components/controller/table-here-switch";
import { IconBook, IconCross, IconDoor } from "@/components/ui/icons";
import type { GameView } from "@/shared/views";
import { focusAfterMenu, keepFocusIn } from "./game-menu-focus";
import { MenuSoundRow } from "./menu-sound-row";
import { RoomLinkRow } from "./room-link-row";
import "./game-menu.css";

export function GameMenuSheet({
  view,
  controller,
  endingShown,
  onRules,
  onEndGame,
  onClose,
}: {
  view: GameView;
  controller: boolean;
  endingShown: boolean;
  onRules: () => void;
  onEndGame?: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const here = useTableHere();
  const host = view.players.find((player) => player.isHost);

  const show = useCallback((dialog: HTMLDialogElement | null) => {
    if (!dialog) {
      return;
    }

    if (!dialog.open) {
      dialog.showModal();
    }

    const release = keepFocusIn(dialog);

    return () => {
      release();
      dialog.close();
      queueMicrotask(focusAfterMenu);
    };
  }, []);

  return (
    <dialog
      ref={show}
      className="sl-sheet sl-menu"
      aria-label="Menu"
      data-over={controller ? "controller" : "table"}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open && event.currentTarget.isConnected) {
          onClose();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="sl-panel sl-sheet__panel sl-menu__panel">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-[1.625rem] leading-tight font-medium lg:text-xl">
            Menu
          </h2>
          <button
            type="button"
            className="text-ink-muted hover:text-ink -mr-2.5 grid size-11 cursor-pointer place-items-center rounded-full"
            aria-label="Close menu"
            onClick={onClose}
          >
            <IconCross size={20} />
          </button>
        </div>
        <RoomLinkRow code={view.code} />
        {controller ? null : <MenuSoundRow />}
        {view.bigScreen || here ? (
          <div className="sl-menu__row">
            <TableHereSwitch />
          </div>
        ) : null}
        <div className="sl-menu__row py-0">
          <button
            type="button"
            className="sl-menu__action flex-none font-bold"
            aria-haspopup="dialog"
            onClick={onRules}
          >
            <IconBook size={22} className="text-ink-muted" />
            Rules
          </button>
        </div>
        {onEndGame ? (
          <div className="sl-menu__last">
            <button
              type="button"
              className="sl-menu__action"
              aria-haspopup="dialog"
              aria-labelledby={`${id}-end`}
              aria-describedby={`${id}-end-note`}
              data-end-game=""
              onClick={onEndGame}
            >
              <IconDoor size={22} className="text-ink-muted" />
              <span className="min-w-0 flex-1">
                <span id={`${id}-end`} className="block font-bold">
                  End game
                </span>
                <span
                  id={`${id}-end-note`}
                  className="text-ink-muted block text-base leading-snug"
                >
                  Takes everyone back to the lobby
                </span>
              </span>
            </button>
          </div>
        ) : null}
        {host && !view.you.isHost && !endingShown ? (
          <p className="sl-menu__last text-ink-muted pb-1 text-base leading-snug wrap-anywhere">
            Only the host, {host.name}, can end the game.
          </p>
        ) : null}
      </div>
    </dialog>
  );
}
