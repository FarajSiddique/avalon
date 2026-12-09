import { cutLine, cutNames } from "./cut-names";

interface Named {
  readonly players: ReadonlyArray<{ readonly name: string }>;
}

export function CutText({ view, text }: { view: Named; text: string }) {
  const seen = cutLine(cutNames(view), text);

  if (seen === text) {
    return text;
  }

  return (
    <>
      <span aria-hidden="true" data-cut={text}>
        {seen}
      </span>
      <span className="sr-only">{text}</span>
    </>
  );
}
