import { Link } from "@tanstack/react-router";
import { GuideContent } from "./guide-content";

export function GuideScreen() {
  return (
    <main className="relative z-10 mx-auto w-full max-w-2xl px-4 pt-5 pb-10 lg:pt-12">
      <header className="mb-5">
        <Link
          to="/"
          className="text-ink-muted hover:text-ink inline-flex min-h-11 items-center underline underline-offset-4"
        >
          Back to the start
        </Link>
        <h1 className="font-display text-ink mt-2 text-[2.25rem] leading-tight font-medium lg:text-5xl">
          How to play
        </h1>
      </header>
      <div className="sl-panel p-4 sm:p-5 lg:p-8">
        <GuideContent heading="h2" />
      </div>
      <Link to="/" className="sl-btn sl-btn--primary mt-6 w-full">
        Create or join a room
      </Link>
    </main>
  );
}
