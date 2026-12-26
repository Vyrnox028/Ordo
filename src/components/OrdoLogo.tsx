export function OrdoMark({
  className = 'h-8 w-8',
}: {
  className?: string;
  variant?: 'auto' | 'light' | 'dark';
}) {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      strokeWidth="16"
      strokeLinecap="round"
      strokeLinejoin="round"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <path d="M24 62L14 52Q9 47 14 42L42 14Q47 9 52 14L62 24" stroke="#8B4DFF" />
      <path d="M76 38L86 48Q91 53 86 58L58 86Q53 91 48 86L38 76" stroke="#3BA8FF" />
    </svg>
  );
}

export function OrdoLogo({
  compact = false,
  size = 'md',
  className = '',
}: {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const iconClass =
    size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-10 w-10' : 'h-8 w-8';
  const titleClass =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';
  const subClass =
    size === 'sm' ? 'text-[9px]' : size === 'lg' ? 'text-[10.5px]' : 'text-[9.5px]';

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 select-none ${className}`}>
      <OrdoMark className={iconClass} />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span
            className={`font-display ${titleClass} font-bold tracking-[0.04em] text-white whitespace-nowrap`}
          >
            ORDO
          </span>
          <span
            className={`${subClass} mt-1 font-medium uppercase tracking-[0.22em] text-[#B4B8D9] whitespace-nowrap`}
          >
            by LUMORA
          </span>
        </span>
      )}
    </span>
  );
}

/** Soft purple and blue glowing curved ribbons behind the #05061A workspace */
export function CosmicGlowCurves() {
  return (
    <svg
      className="ordo-glow-curves"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ordo-curve-purple" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#8B3DFF" stopOpacity="0.48" />
          <stop offset="55%" stopColor="#3B82F6" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#38D5FF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="ordo-curve-cyan" x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38D5FF" stopOpacity="0.42" />
          <stop offset="50%" stopColor="#3B82F6" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#8B3DFF" stopOpacity="0" />
        </linearGradient>
        <filter id="ordo-glow-blur" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="28" />
        </filter>
      </defs>
      <g filter="url(#ordo-glow-blur)">
        <path
          d="M-120 260C180 60 440 420 760 220C1060 32 1280 210 1560 90"
          stroke="url(#ordo-curve-purple)"
          strokeWidth="64"
          strokeLinecap="round"
        />
        <path
          d="M-80 760C220 520 520 820 880 610C1140 460 1320 590 1560 440"
          stroke="url(#ordo-curve-cyan)"
          strokeWidth="58"
          strokeLinecap="round"
        />
      </g>
      {/* Crisp subtle translucent accent lines */}
      <path
        d="M-120 250C180 50 440 410 760 210C1060 22 1280 200 1560 80"
        stroke="url(#ordo-curve-purple)"
        strokeWidth="1.5"
        opacity="0.55"
      />
      <path
        d="M-80 750C220 510 520 810 880 600C1140 450 1320 580 1560 430"
        stroke="url(#ordo-curve-cyan)"
        strokeWidth="1.5"
        opacity="0.5"
      />
    </svg>
  );
}
