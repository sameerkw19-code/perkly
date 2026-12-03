// Laser-treatment stamp icons drawn for Perkly in the lucide style (24×24, stroke, round ends), because lucide has
// none: a laser handpiece firing a beam, and a smooth leg (hair removal). Same props as the other stamp icons.
type P = { size?: number; color?: string; strokeWidth?: number } & React.SVGProps<SVGSVGElement>;

function Svg({ size = 24, color = "currentColor", strokeWidth = 2, children, ...rest }: P & { children: React.ReactNode }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color}
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}

/** A laser handpiece firing a beam onto a point, with a small flash. */
export function LaserPen(props: P) {
  return (
    <Svg {...props}>
      <rect x="14" y="1.5" width="5" height="11" rx="2" transform="rotate(45 16.5 7)" />
      <path d="M11.8 11.7L8.5 15" />
      <circle cx="7" cy="16.5" r="1.2" />
      <path d="M7 20v1.5M3.5 16.5H2M4.5 14l-.8-.8M9.5 19l.8.8M4.5 19l-.8.8" />
    </Svg>
  );
}

/** A smooth leg (laser hair removal). */
export function SmoothLeg(props: P) {
  return (
    <Svg {...props}>
      <path d="M8 2c0 4.5 1.2 8 1.4 11.2.2 2.8-.6 4.8-.6 6.3 0 1.4 1 2.5 2.6 2.5h6.4c1.3 0 1.6-1.6.4-2.1l-4.3-1.8c-.3-2.4.4-4.8.6-7.6.2-3.2-.3-5.8.5-8.5" />
      <path d="M19 4.5l1-1M20.5 7.5h1.5M19 10.5l1 1" />
    </Svg>
  );
}
