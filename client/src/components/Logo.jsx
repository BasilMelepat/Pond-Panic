// Flat, ink-outlined print duck. Keep in sync with public/icons/icon.svg.
export default function Logo({ size = 120 }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 120 120" role="img" aria-label="Pond Panic duck">
      <ellipse cx="60" cy="104" rx="44" ry="8" fill="#0a2224" opacity="0.35" />
      <g stroke="#112220" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
        <path d="M17 68 L3 56 L17 84 Z" fill="#ffc72c" />
        <ellipse cx="54" cy="76" rx="38" ry="26" fill="#ffc72c" />
        <circle cx="78" cy="44" r="22" fill="#ffc72c" />
        <path d="M95 40 L115 46 L95 54 Z" fill="#ff4b1f" />
        <path d="M71 23 Q60 12 70 4" fill="none" strokeWidth="3.5" />
      </g>
      <ellipse cx="46" cy="78" rx="17" ry="10" fill="#e8a800" transform="rotate(-12 46 78)" />
      <circle cx="84" cy="38" r="4" fill="#112220" />
      <circle cx="85.3" cy="36.7" r="1.3" fill="#f4ecd6" />
      <circle cx="71" cy="4" r="6" fill="#ff4b1f" stroke="#112220" strokeWidth="3" />
      <circle cx="71" cy="4" r="2.4" fill="#ffc72c" />
    </svg>
  );
}
