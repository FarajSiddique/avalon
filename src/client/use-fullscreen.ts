import { useSyncExternalStore } from "react";
import { noSnapshot } from "./no-subscription";

export interface Fullscreen {
  active: boolean;
  available: boolean;
  toggle: () => void;
}

export function toggleFullscreen(): void {
  if (!document.fullscreenEnabled) {
    return;
  }

  const change = document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen();

  change.catch(() => {});
}

function subscribe(change: () => void): () => void {
  document.addEventListener("fullscreenchange", change);

  return () => document.removeEventListener("fullscreenchange", change);
}

const TYPING_TAGS: ReadonlySet<string> = new Set([
  "INPUT",
  "TEXTAREA",
  "SELECT",
]);

function isTyping(target: EventTarget | null): boolean {
  if (!target || !("tagName" in target) || typeof target.tagName !== "string") {
    return false;
  }

  return (
    TYPING_TAGS.has(target.tagName) ||
    ("isContentEditable" in target && target.isContentEditable === true)
  );
}

function onFullscreenKey(event: KeyboardEvent): void {
  if (
    event.key.toLowerCase() !== "f" ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    isTyping(event.target)
  ) {
    return;
  }

  event.preventDefault();
  toggleFullscreen();
}

function holdFullscreenKey(): () => void {
  document.addEventListener("keydown", onFullscreenKey);

  return () => document.removeEventListener("keydown", onFullscreenKey);
}

export function useFullscreenKey(): void {
  useSyncExternalStore(holdFullscreenKey, noSnapshot, noSnapshot);
}

export function useFullscreen(): Fullscreen {
  const active = useSyncExternalStore(
    subscribe,
    () => document.fullscreenElement !== null,
    () => false,
  );
  const available = useSyncExternalStore(
    subscribe,
    () => document.fullscreenEnabled,
    () => false,
  );

  return { active, available, toggle: toggleFullscreen };
}
