export function BigScreenHint({ className = "" }: { className?: string }) {
  return (
    <p className={`text-ink-muted text-base leading-snug ${className}`}>
      Playing in one room? Open avalononline.app on a laptop and choose Show a
      room on a big screen.
    </p>
  );
}
