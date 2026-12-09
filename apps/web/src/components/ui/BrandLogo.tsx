import Link from "next/link";

export interface BrandMarkProps {
  readonly size?: number;
  readonly className?: string;
}

/**
 * Stitch dual-theme GitUni emblem:
 * - Light (Linen & Navy): #14213D navy tile + #FFB020 warm amber fork-right mark
 * - Dark (Carbon & Lime): #0D0D0E carbon tile + #C8F03C electric lime fork-right mark
 */
export function BrandMark({ size = 30, className = "" }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="8"
        className="fill-header stroke-outline-variant/60"
        strokeWidth="1.4"
      />
      <path
        d="M11 22V10"
        className="stroke-header-active"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M11 21C11 16.5 14 15.5 17 15.5C19.5 15.5 21 14 21 11.5"
        className="stroke-header-active"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="11" cy="9.5" r="3" className="fill-header-active" />
      <circle cx="11" cy="9.5" r="1.1" className="fill-header" />
      <circle cx="21" cy="10.5" r="3" className="fill-header-active" />
      <circle cx="21" cy="10.5" r="1.1" className="fill-header" />
      <circle cx="11" cy="22.5" r="3" className="fill-header-active" />
    </svg>
  );
}

export interface BrandLogoProps {
  readonly href?: string;
  readonly showWordmark?: boolean;
  readonly size?: number;
}

export function BrandLogo({ href = "/", showWordmark = true, size = 30 }: BrandLogoProps) {
  return (
    <Link
      href={href}
      aria-label="GitUni home"
      className="inline-flex items-center gap-2.5 text-on-surface shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-md"
    >
      <BrandMark size={size} />
      {showWordmark ? (
        <span className="font-title text-title-lg font-bold tracking-tight text-on-surface">
          GitUni
        </span>
      ) : null}
    </Link>
  );
}
