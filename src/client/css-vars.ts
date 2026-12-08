import type { CSSProperties } from "react";

export type StyleWithVars = CSSProperties & {
  [name: `--${string}`]: string | number;
};

export function cssVars(style: StyleWithVars): CSSProperties {
  return style;
}
