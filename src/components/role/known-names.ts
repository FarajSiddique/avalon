export interface KnownName {
  full: string;
  shown: string;
}

export const SAFE_PREFIX = 10;
const HEAD = 3;

function sharedPrefix(a: string, b: string): number {
  const left = a.toLocaleLowerCase();
  const right = b.toLocaleLowerCase();
  let length = 0;

  while (length < left.length && left[length] === right[length]) {
    length += 1;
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
