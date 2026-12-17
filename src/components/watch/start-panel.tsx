import { IconArrowRight } from "@/components/ui/icons";
import { FullscreenButton } from "./fullscreen-button";

export function StartPanel({
  code,
  onStart,
}: {
  code: string;
  onStart: () => void;
}) {
  return (
    <div className="sl-panel sl-rise sl-seq flex w-full max-w-[60rem] flex-col gap-6 p-8 lg:p-12">
      <p className="sl-eyebrow">The big screen</p>
      <h1 className="sl-watch-title">Show room {code} on this screen</h1>
      <p className="sl-watch-status text-ink-muted">
        Start it here, then ask the host to allow it on their phone. Sound and
        the screen lock are set up when you press Start.
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          className="sl-btn sl-btn--primary px-8"
          onClick={onStart}
        >
          Start the big screen
          <IconArrowRight size={18} />
        </button>
        <FullscreenButton labelled />
      </div>
    </div>
  );
}
