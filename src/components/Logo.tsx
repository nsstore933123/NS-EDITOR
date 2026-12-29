export function NsLogoMark({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ns-bg-grad" x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id="ns-layer-grad" x1="8" y1="8" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#93C5FD" />
          <stop offset="100%" stopColor="#FFFFFF" />
        </linearGradient>
      </defs>
      {/* Back beveled obsidian/blue plate */}
      <rect x="2" y="2" width="36" height="36" rx="10" fill="url(#ns-bg-grad)" />
      <rect
        x="2.5"
        y="2.5"
        width="35"
        height="35"
        rx="9.5"
        stroke="white"
        strokeOpacity="0.22"
      />
      {/* Isometric layered paper / image frame */}
      <path
        d="M11 11.5C11 10.67 11.67 10 12.5 10H22L28 16V27.5C28 28.33 27.33 29 26.5 29H12.5C11.67 29 11 28.33 11 27.5V11.5Z"
        fill="white"
        fillOpacity="0.16"
      />
      {/* Precision N + S monogram */}
      <path
        d="M11.5 26.5V13.5L19.5 26.5V13.5"
        stroke="#FFFFFF"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M28.5 15.6C28.5 14.1 27 13.2 25.1 13.2C23.2 13.2 21.8 14.1 21.8 15.7C21.8 17.5 23.4 18 25.2 18.5C27.2 19 28.8 19.7 28.8 21.8C28.8 23.7 27.2 25 25 25C22.9 25 21.5 24 21.5 22.3"
        stroke="url(#ns-layer-grad)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
