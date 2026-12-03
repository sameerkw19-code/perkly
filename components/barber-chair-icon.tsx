// Barber chair stamp icon (side view: headrest, back, armrest, seat, footrest, pump column and round base), drawn in
// the same style as the lucide icons (24×24, stroke, round ends), because lucide has no barber chair. Takes the same
// props the stamp icons are given.
export function BarberChair({ size = 24, color = "currentColor", strokeWidth = 2, ...rest }: { size?: number; color?: string; strokeWidth?: number } & React.SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color}
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <path d="M5 2.5h3.5" />
      <rect x="4.5" y="5" width="4.5" height="8.5" rx="2" />
      <path d="M9 9.5h6v4" />
      <rect x="3" y="13.5" width="15" height="3" rx="1.5" />
      <path d="M18 16.5l2 3.5h2" />
      <path d="M10.5 16.5V20" />
      <path d="M6 21.5h9" />
    </svg>
  );
}
