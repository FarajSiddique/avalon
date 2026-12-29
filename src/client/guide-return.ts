let leftForGuide = false;

export function leaveForGuide(): void {
  leftForGuide = true;
}

export function focusAfterGuide(link: HTMLElement | null): void {
  if (!link || !leftForGuide) {
    return;
  }

  leftForGuide = false;
  link.focus({ preventScroll: true });
}
