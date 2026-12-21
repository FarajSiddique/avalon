import type { Emblem, Headwear } from "@/shared/avatar";
import type { LookPart } from "./look-parts";

export type LookIconName =
  LookPart | Headwear | Emblem | "undo" | "previous" | "next";

const PATHS: Record<LookIconName, string> = {
  skin: "M12 2C10 6 5 10 5 15a7 7 0 0 0 14 0c0-5-5-9-7-13ZM8.5 15a3.5 3.5 0 0 0 3.5 3.5",
  headwear: "M3 18 1.7 7l5.8 4L12 4l4.5 7 5.8-4L21 18ZM4 21h16",
  cloak:
    "M8 4q4 3 8 0l3 3 3 13q-10 3-20 0L5 7ZM5 7q7 5 14 0M10 10 7 20M14 10l3 10",
  emblem: "M12 2q2 8 10 10-8 2-10 10-2-8-10-10 8-2 10-10Z",
  body: "M16 6a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a8 6 0 0 1 16 0v2Z",
  undo: "M9 5 3 11l6 6M3 11h12a6 6 0 0 1 6 6v2",
  previous: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  bare: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM6 18 18 6",
  hood: "M12 2C4 4 4 9 3 17l9 5 9-5C20 9 20 4 12 2ZM12 6q-5 3-5 10l5 3 5-3q0-7-5-10Z",
  helm: "M3 12q0-9 9-9t9 9v8l-4 1v-9H7v9l-4-1ZM2 12h20M12 3v12M9 2h6",
  circlet:
    "M2 9q3-3 10-3t10 3l-1 5-6 1M2 9l1 5 6 1M2 10l7 3m6 0 7-3m-10 0-3 4 3 5 3-5Z",
  cap: "M2 15q8-3 18-1l2 3q-10-2-20 0ZM4 14C3 6 11 6 16 11M15 14Q16 2 22 3q1 6-7 9",
  wizard:
    "M2 19.5q10 3.5 20 0q-10-3-20 0ZM5.5 18.6 10.6 6.2Q12.4 2 18 2.6q-3.3 1.4-3.6 4.7l2.6 11.3M12.4 11v3.2M10.8 12.6h3.2",
  star: "M12 2q2 8 10 10-8 2-10 10-2-8-10-10 8-2 10-10Z",
  moon: "M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4",
  leaf: "M5 19Q1 6 21 3q-1 20-16 16ZM3 21 15 9",
  key: "M12 8a5 5 0 1 1-10 0 5 5 0 1 1 10 0Zm-1 4 10 10m-6-6 3-3m0 6 3-3",
};

export function LookIcon({
  name,
  size = 22,
}: {
  name: LookIconName;
  size?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="flex-none"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
