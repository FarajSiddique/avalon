import { useRef } from "react";
import { AboutSheet } from "@/components/landing/about-sheet";

export function FanNote() {
  const sheet = useRef<HTMLDialogElement>(null);

  return (
    <>
      <p className="sl-fan-note sl-over-scene sl-rise sl-seq text-ink-muted mt-3 px-1 text-[0.8125rem] leading-snug lg:max-w-[30rem]">
        Fan-made and non-commercial. Not affiliated with the publishers.{" "}
        <button
          type="button"
          aria-haspopup="dialog"
          className="sl-fan-note__about"
          onClick={() => sheet.current?.showModal()}
        >
          About
        </button>
      </p>
      <AboutSheet ref={sheet} />
    </>
  );
}
