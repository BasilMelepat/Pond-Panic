export default function Logo({ size = 96 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label="Pond Panic duck">
      <defs>
        <radialGradient id="lg" cx="50%" cy="35%" r="75%">
          <stop offset="0" stopColor="#ffe27a" />
          <stop offset="1" stopColor="#ffb300" />
        </radialGradient>
      </defs>
      <ellipse cx="58" cy="98" rx="42" ry="9" fill="rgba(0,0,0,0.25)" />
      <ellipse cx="54" cy="74" rx="38" ry="27" fill="url(#lg)" stroke="#c99700" strokeWidth="3" />
      <path d="M18 66 L2 56 L16 82 Z" fill="#ffc21a" stroke="#c99700" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="76" cy="42" r="22" fill="url(#lg)" stroke="#c99700" strokeWidth="3" />
      <path d="M94 38 L114 44 L94 52 Z" fill="#ff8a3d" stroke="#d9641a" strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="82" cy="36" r="3.6" fill="#17202a" />
      <circle cx="83.2" cy="34.8" r="1.1" fill="#fff" />
      <ellipse cx="46" cy="76" rx="18" ry="11" fill="#f2b800" transform="rotate(-12 46 76)" />
      <path d="M70 21 Q60 10 70 3" fill="none" stroke="#6b4a2b" strokeWidth="3" strokeLinecap="round" />
      <circle cx="71" cy="3" r="5" fill="#ff5a4f" />
      <circle cx="71" cy="3" r="2.4" fill="#ffd23f" />
    </svg>
  );
}
