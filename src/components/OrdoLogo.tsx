export function OrdoMark({
  className = 'h-7 w-7',
  variant = 'auto',
}: {
  className?: string;
  variant?: 'auto' | 'light' | 'dark';
}) {
  // Three stacked folder tabs forming the letter "O"
  const tileFill =
    variant === 'light'
      ? 'fill-[#F8F5EE]'
      : variant === 'dark'
      ? 'fill-[#14213D]'
      : 'fill-[#14213D] dark:fill-[#1D2B47]';
  const counterFill =
    variant === 'light'
      ? 'fill-[#F8F5EE]'
      : variant === 'dark'
      ? 'fill-[#14213D]'
      : 'fill-[#14213D] dark:fill-[#1D2B47]';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <rect x="1" y="1" width="46" height="46" rx="11" className={tileFill} />
      {/* Back folder tab */}
      <path
        d="M11.5 11.2C11.5 9.6 12.8 8.4 14.3 8.4H22.1C23.2 8.4 24.2 9 24.7 9.9L25.6 11.2H33.7C35.2 11.2 36.5 12.5 36.5 14V34C36.5 35.5 35.2 36.8 33.7 36.8H14.3C12.8 36.8 11.5 35.5 11.5 34V11.2Z"
        fill="#E6DFD0"
      />
      {/* Middle sage-green folder tab */}
      <path
        d="M9.8 14.6C9.8 13.1 11.1 11.8 12.6 11.8H21C22.1 11.8 23.1 12.4 23.6 13.3L24.5 14.6H35.4C36.9 14.6 38.2 15.9 38.2 17.4V35.4C38.2 36.9 36.9 38.2 35.4 38.2H12.6C11.1 38.2 9.8 36.9 9.8 35.4V14.6Z"
        className="fill-[#2C6550] dark:fill-[#4E9F81]"
      />
      {/* Front cream paper folder tab */}
      <path
        d="M8.1 18C8.1 16.5 9.4 15.2 10.9 15.2H19.9C21 15.2 22 15.8 22.5 16.7L23.4 18H37.1C38.6 18 39.9 19.3 39.9 20.8V36.8C39.9 38.3 38.6 39.6 37.1 39.6H10.9C9.4 39.6 8.1 38.3 8.1 36.8V18Z"
        fill="#F8F5EE"
      />
      {/* Inner counter-form shaping the "O" */}
      <rect x="16" y="21.6" width="16" height="11.6" rx="5.8" className={counterFill} />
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
    size === 'sm' ? 'h-6 w-6' : size === 'lg' ? 'h-9 w-9' : 'h-7 w-7';
  const textClass =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 select-none ${className}`}>
      <OrdoMark className={iconClass} />
      {!compact && (
        <span
          className={`font-display ${textClass} font-bold tracking-tight text-[#14213D] dark:text-[#E9EEF6] whitespace-nowrap`}
        >
          Ordo
        </span>
      )}
    </span>
  );
}
