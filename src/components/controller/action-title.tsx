import type { ReactNode } from "react";

export function ActionTitle({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div>
      <h1 className="font-display text-[1.75rem] leading-tight font-medium">
        {title}
      </h1>
      {children ? (
        <p className="mt-1 text-[1.0625rem] leading-snug">{children}</p>
      ) : null}
    </div>
  );
}
