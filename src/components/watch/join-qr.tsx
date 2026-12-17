import { useMemo } from "react";
import { encode } from "uqr";

const QUIET_MODULES = 4;

function modulePath(rows: ReadonlyArray<ReadonlyArray<boolean>>): string {
  const parts: Array<string> = [];

  rows.forEach((row, y) => {
    let x = 0;

    while (x < row.length) {
      if (!row[x]) {
        x += 1;

        continue;
      }

      const start = x;

      while (x < row.length && row[x]) {
        x += 1;
      }

      parts.push(
        `M${start + QUIET_MODULES} ${y + QUIET_MODULES}h${x - start}v1h-${x - start}z`,
      );
    }
  });

  return parts.join("");
}

export function JoinQr({ link, label }: { link: string; label: string }) {
  const { size, path } = useMemo(() => {
    const { data, size: modules } = encode(link, { ecc: "M", border: 0 });

    return { size: modules + QUIET_MODULES * 2, path: modulePath(data) };
  }, [link]);

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      data-testid="join-qr"
      data-link={link}
      className="sl-watch-qr"
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="var(--qr-light)" />
      <path d={path} fill="var(--qr-dark)" />
    </svg>
  );
}
