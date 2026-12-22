export function BigScreenHint({ className = "" }: { className?: string }) {
  return (
    <p className={`text-ink-muted text-base leading-snug ${className}`}>
      Playing in one room? Open avalononline.app on a laptop, enter the code and
      choose Show on a big screen.
    </p>
  );
}
