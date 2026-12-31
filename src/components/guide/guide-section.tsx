import { useId, type ReactNode } from "react";

export function GuideSection({
  as: Heading,
  title,
  icon,
  optional = false,
  children,
}: {
  as: "h2" | "h3";
  title: string;
  icon: ReactNode;
  optional?: boolean;
  children: ReactNode;
}) {
  const id = useId();

  return (
    <section
      aria-labelledby={id}
      className="border-line border-t border-dashed py-5 first:border-t-0 first:pt-0 last:pb-0"
    >
      <div className="mb-2 flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="text-accent flex-none">{icon}</span>
        <Heading
          id={id}
          className="font-display text-ink text-[1.375rem] leading-tight font-medium"
        >
          {title}
        </Heading>
        {optional ? (
          <span className="sl-chip text-ink-muted">Optional</span>
        ) : null}
      </div>
      <div className="text-ink flex flex-col gap-3 text-[1.0625rem] leading-relaxed">
        {children}
      </div>
    </section>
  );
}
