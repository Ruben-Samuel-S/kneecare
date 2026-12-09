import { cn } from '@/lib/utils';

/**
 * Decorative knee-brace illustration for the Home hero (line art, no product photo).
 * Colours come from the design tokens so it follows light/dark mode.
 */
export function HeroIllustration({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 280 260"
      className={cn('[--brace:var(--primary)] dark:[--brace:#9fb4da]', className)}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id="hero-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hero-leg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--brace)" stopOpacity="0.16" />
          <stop offset="100%" stopColor="var(--brace)" stopOpacity="0.08" />
        </linearGradient>
      </defs>

      {/* glow + rings behind the knee */}
      <circle cx="150" cy="122" r="110" fill="url(#hero-glow)" />
      <circle
        cx="150"
        cy="122"
        r="78"
        fill="none"
        stroke="var(--accent)"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />
      <circle
        cx="150"
        cy="122"
        r="100"
        fill="none"
        stroke="var(--accent)"
        strokeOpacity="0.18"
        strokeWidth="1.5"
        strokeDasharray="4 6"
      />

      {/* leg: thigh and shank (slightly flexed) */}
      <path
        d="M118 0 C116 40 126 86 132 112 L168 112 C170 80 168 40 172 0 Z"
        fill="url(#hero-leg)"
        stroke="var(--brace)"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />
      <path
        d="M132 132 C128 170 120 210 118 248 L150 248 C152 210 160 172 168 132 Z"
        fill="url(#hero-leg)"
        stroke="var(--brace)"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />

      {/* brace: side bars + straps */}
      <g stroke="var(--brace)" strokeWidth="7" strokeLinecap="round" fill="none">
        <path d="M128 40 L134 110" />
        <path d="M134 134 L126 210" />
      </g>
      <g fill="var(--brace)">
        <rect x="114" y="46" width="62" height="12" rx="6" />
        <rect x="118" y="84" width="54" height="10" rx="5" />
        <rect x="122" y="150" width="46" height="10" rx="5" />
        <rect x="116" y="188" width="46" height="12" rx="6" />
      </g>

      {/* hinge */}
      <circle cx="134" cy="122" r="17" fill="var(--card)" stroke="var(--brace)" strokeWidth="5" />
      <circle cx="134" cy="122" r="6" fill="var(--accent)" />

      {/* IMU pods */}
      <rect x="146" y="64" width="20" height="14" rx="3" fill="var(--accent)" />
      <rect x="140" y="168" width="20" height="14" rx="3" fill="var(--accent)" />

      {/* live signal card */}
      <g transform="translate(196 150)">
        <rect
          width="78"
          height="52"
          rx="10"
          fill="var(--card)"
          stroke="var(--border)"
          strokeWidth="1"
        />
        <text
          x="10"
          y="18"
          fontSize="9"
          fontWeight="600"
          fill="var(--muted-foreground)"
          fontFamily="inherit"
        >
          KNEE ANGLE
        </text>
        <path
          d="M10 38 C18 38 20 26 28 26 S38 42 46 42 S56 30 68 30"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
