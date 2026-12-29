function focusIsLost(): boolean {
  return (
    document.activeElement === null || document.activeElement === document.body
  );
}

export function focusAfterEndGame(): void {
  if (!focusIsLost()) {
    return;
  }

  document
    .querySelector<HTMLElement>("[data-end-game]")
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
