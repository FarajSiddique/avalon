import type { ReactNode } from "react";

interface IconProps {
  size?: number;
  className?: string;
  title?: string;
}

function Icon({
  size = 20,
  className,
  title,
  filled = false,
  children,
}: IconProps & { filled?: boolean; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      style={{ flex: "none" }}
    >
      {children}
    </svg>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 12.6l4.4 4.4L19 7.4" strokeWidth={2.4} />
    </Icon>
  );
}

export function IconCross(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" strokeWidth={2.4} />
    </Icon>
  );
}

export function IconApprove(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx={12} cy={12} r={9.2} />
      <path d="M7.8 12.4l2.9 2.9 5.5-6.1" strokeWidth={2.2} />
    </Icon>
  );
}

export function IconReject(props: IconProps) {
  return (
    <Icon {...props}>
      <rect
        x={5.2}
        y={5.2}
        width={13.6}
        height={13.6}
        rx={3}
        transform="rotate(45 12 12)"
      />
      <path d="M9.4 9.4l5.2 5.2M14.6 9.4l-5.2 5.2" strokeWidth={2.2} />
    </Icon>
  );
}

export function IconShield(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3l7 2.4v5.7c0 4.4-2.9 7.9-7 9.4-4.1-1.5-7-5-7-9.4V5.4z" />
      <path d="M8.9 11.6l2.3 2.3 4-4.4" />
    </Icon>
  );
}

export function IconDagger(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 21.5l-2.7-10h5.4z" />
      <path d="M7 11.5h10M12 11.5V5.6" />
      <circle cx={12} cy={4} r={1.5} />
    </Icon>
  );
}

export function IconCrown(props: IconProps) {
  return (
    <Icon {...props} filled>
      <path
        d="M4.6 18l-1.5-9.4 5 3.9L12 5.2l3.9 7.3 5-3.9L19.4 18z"
        stroke="var(--art-outline)"
        strokeWidth={1.4}
      />
    </Icon>
  );
}

export function IconStar(props: IconProps) {
  return (
    <Icon {...props} filled>
      <path d="M12 2Q13 11 22 12Q13 13 12 22Q11 13 2 12Q11 11 12 2Z" />
    </Icon>
  );
}

export function IconChevronDown(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 9.5l6 6 6-6" strokeWidth={2.2} />
    </Icon>
  );
}

export function IconCopy(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x={8.5} y={8.5} width={11.5} height={11.5} rx={3} />
      <path d="M15.5 5.2A2.7 2.7 0 0 0 13 4H6.7A2.7 2.7 0 0 0 4 6.7V13a2.7 2.7 0 0 0 1.2 2.3" />
    </Icon>
  );
}

export function IconShare(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 14.5V4M8 7.6L12 3.6l4 4" />
      <path d="M8.5 10.5H7A2.5 2.5 0 0 0 4.5 13v5A2.5 2.5 0 0 0 7 20.5h10a2.5 2.5 0 0 0 2.5-2.5v-5A2.5 2.5 0 0 0 17 10.5h-1.5" />
    </Icon>
  );
}

export function IconMoon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M20 14.6A8.6 8.6 0 0 1 9.4 4a8.6 8.6 0 1 0 10.6 10.6z" />
    </Icon>
  );
}

export function IconTarget(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx={12} cy={12} r={8} />
      <circle cx={12} cy={12} r={3.6} />
      <path d="M12 2v3.2M12 18.8V22M2 12h3.2M18.8 12H22" />
    </Icon>
  );
}

export function IconRing(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx={12} cy={12} r={7.6} strokeDasharray="3.2 3.6" />
    </Icon>
  );
}

export function IconEyeOff(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 12s3.3-6.2 9-6.2c1.5 0 2.9.4 4 1M21 12s-3.3 6.2-9 6.2c-1.5 0-2.8-.4-4-1" />
      <path d="M4.5 19.5l15-15" />
      <path d="M9.9 14.1a3 3 0 0 1 4.2-4.2" />
    </Icon>
  );
}

export function IconLock(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x={5} y={10.8} width={14} height={9.4} rx={2.8} />
      <path d="M8.2 10.8V8a3.8 3.8 0 0 1 7.6 0v2.8M12 14.6v2" />
    </Icon>
  );
}

export function IconArrowRight(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 12h14M13.2 6.2L19 12l-5.8 5.8" strokeWidth={2.2} />
    </Icon>
  );
}

export function IconSun(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx={12} cy={12} r={4.2} />
      <path d="M12 2.6v2.6M12 18.8v2.6M2.6 12h2.6M18.8 12h2.6M5.4 5.4l1.8 1.8M16.8 16.8l1.8 1.8M5.4 18.6l1.8-1.8M16.8 7.2l1.8-1.8" />
    </Icon>
  );
}

export function IconCrackedMoon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx={12} cy={12} r={8.8} />
      <path d="M13.2 3.6l-3 5.6 4.2 2.6-3.4 8.4" />
    </Icon>
  );
}

export function IconWaves(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 9.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 15.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
    </Icon>
  );
}

export function IconHold(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx={12} cy={12} r={3.4} />
      <path d="M12 3.2a8.8 8.8 0 0 1 8.8 8.8M12 20.8A8.8 8.8 0 0 1 3.2 12" />
    </Icon>
  );
}

export function IconSound(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 9.6h3.2L12 5.6v12.8l-4.8-4H4z" />
      <path d="M15.4 9.2a4 4 0 0 1 0 5.6M18 6.8a7.4 7.4 0 0 1 0 10.4" />
    </Icon>
  );
}

export function IconSoundLow(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 9.6h3.2L12 5.6v12.8l-4.8-4H4z" />
      <path d="M15.4 9.2a4 4 0 0 1 0 5.6" />
    </Icon>
  );
}

export function IconSoundOff(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 9.6h3.2L12 5.6v12.8l-4.8-4H4z" />
      <path d="M15.6 9.6l4.8 4.8M20.4 9.6l-4.8 4.8" />
    </Icon>
  );
}

export function IconMirror(props: IconProps) {
  return (
    <Icon {...props}>
      <ellipse cx={12} cy={9} rx={5.6} ry={6.4} />
      <path d="M12 15.4v5.4M9.2 20.8h5.6M9.6 6.4a3.4 3.4 0 0 1 2.4-1.2" />
    </Icon>
  );
}

export function IconBook(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 6.4C9.8 4.8 6.6 4.4 3.2 4.8v13.4c3.4-.4 6.6 0 8.8 1.6 2.2-1.6 5.4-2 8.8-1.6V4.8c-3.4-.4-6.6 0-8.8 1.6zM12 6.4v13.4" />
    </Icon>
  );
}

export function IconEye(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.8 12s3.4-6.4 9.2-6.4 9.2 6.4 9.2 6.4-3.4 6.4-9.2 6.4S2.8 12 2.8 12z" />
      <circle cx={12} cy={12} r={2.8} />
    </Icon>
  );
}

export function IconHourglass(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 2.8h12M6 21.2h12M7 2.8c0 5.6 10 5.6 10 9.2s-10 3.6-10 9.2M17 2.8c0 5.6-10 5.6-10 9.2s10 3.6 10 9.2" />
    </Icon>
  );
}

export function IconHourglassFilled(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 2.8h12M6 21.2h12" />
      <path
        d="M7 2.8c0 5.6 10 5.6 10 9.2s-10 3.6-10 9.2h10c0-5.6-10-5.6-10-9.2s10-3.6 10-9.2z"
        fill="currentColor"
      />
    </Icon>
  );
}

export function IconClock(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx={12} cy={12} r={8.6} />
      <path d="M12 7v5l3.2 2" />
    </Icon>
  );
}

export function IconScreen(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x={3} y={4.5} width={18} height={12} rx={2} />
      <path d="M9 20.5h6M12 16.5v4" />
    </Icon>
  );
}

export function IconExpand(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </Icon>
  );
}

export function IconMenu(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 7h15M4.5 12h15M4.5 17h15" strokeWidth={2.2} />
    </Icon>
  );
}

export function IconDoor(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M13.5 3.5H6A1.5 1.5 0 0 0 4.5 5v14A1.5 1.5 0 0 0 6 20.5h7.5M10 12h10.5M16.8 8.2l3.7 3.8-3.7 3.8" />
    </Icon>
  );
}
