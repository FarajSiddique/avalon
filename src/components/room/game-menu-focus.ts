function focusIsLost(): boolean {
  return (
    document.activeElement === null || document.activeElement === document.body
  );
}

export function keepFocusIn(dialog: HTMLDialogElement): () => void {
  let focused = document.activeElement;

  const remember = () => {
    focused = document.activeElement;
  };

  const watcher = new MutationObserver(() => {
    if (focused && !focused.isConnected && focusIsLost()) {
      dialog.querySelector("button")?.focus({ preventScroll: true });
    }
  });

  dialog.addEventListener("focusin", remember);
  watcher.observe(dialog, { childList: true, subtree: true });

  return () => {
    watcher.disconnect();
    dialog.removeEventListener("focusin", remember);
  };
}

export function focusAfterMenu(): void {
  if (!focusIsLost()) {
    return;
  }

  document
    .querySelector<HTMLElement>("[data-game-menu]")
    ?.focus({ preventScroll: true });

  if (!focusIsLost()) {
    return;
  }

  const heading = document.querySelector<HTMLElement>("main h1");

  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}
