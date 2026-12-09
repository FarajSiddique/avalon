export interface KnownName {
  full: string;
  shown: string;
}

export const SAFE_PREFIX = 10;
const HEAD = 3;
const LETTERS = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function letters(name: string): Array<string> {
  return Array.from(LETTERS.segment(name), (part) => part.segment);
}

function sharedPrefix(a: string, b: string): number {
  const left = letters(a);
  const right = letters(b);
  let length = 0;

  for (const [at, letter] of left.entries()) {
    const other = right[at];

    if (
      other === undefined ||
      letter.toLocaleLowerCase() !== other.toLocaleLowerCase()
    ) {
      break;
    }

    length += letter.length;
  }

  return length;
}

export function knownNames(names: ReadonlyArray<string>): Array<KnownName> {
  return names.map((full, index) => {
    const shared = Math.max(
      0,
      ...names.map((other, at) =>
        at === index ? 0 : sharedPrefix(full, other),
      ),
    );

    if (shared < SAFE_PREFIX) {
      return { full, shown: full };
    }

    return { full, shown: `${full.slice(0, HEAD)}…${full.slice(shared - 1)}` };
  });
}

export function nameSeparator(index: number, count: number): string {
  if (index >= count - 1) {
    return "";
  }

  return index === count - 2 ? " and " : ", ";
}
