import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { IconStar } from "@/components/ui/icons";

export function WatchNotice({
  eyebrow,
  title,
  children,
  home = false,
  code,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
  home?: boolean;
  code: string;
}) {
  return (
    <div
      className="sl-panel sl-rise sl-seq flex w-full max-w-[60rem] flex-col gap-5 p-8 lg:p-12"
      role="status"
      aria-live="polite"
    >
      <p className="sl-eyebrow">{eyebrow}</p>
      <h1 className="sl-watch-title" data-testid="watch-title">
        {title}
      </h1>
      {children ? <p className="sl-watch-status">{children}</p> : null}
      <p className="text-ink-muted text-lg">
        Room <span data-testid="room-code">{code}</span>
      </p>
      {home ? (
        <Link to="/" className="sl-btn sl-btn--primary self-start px-8">
          <IconStar size={18} />
          Back to home
        </Link>
      ) : null}
    </div>
  );
}
