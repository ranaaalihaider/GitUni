import Link from "next/link";

export interface BrandLogoProps {
  readonly href?: string;
  readonly showWordmark?: boolean;
}

export function BrandLogo({ href = "/", showWordmark = true }: BrandLogoProps) {
  return (
    <Link
      href={href}
      aria-label="GitUni home"
      className="inline-flex items-center gap-2.5 text-on-surface shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary rounded"
    >
      <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true">
        <rect width="26" height="26" rx="6" className="fill-inverse-surface" />
        <circle cx="9" cy="8.5" r="2.2" className="fill-primary" />
        <circle cx="17" cy="8.5" r="2.2" className="fill-secondary" />
        <circle cx="13" cy="17.5" r="2.2" className="fill-on-primary" />
        <path
          d="M9 10.7V13.5C9 14.6 9.9 15.5 11 15.5H13M17 10.7V13.5C17 14.6 16.1 15.5 15 15.5H13"
          className="stroke-outline"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
      {showWordmark ? (
        <span className="font-title text-title-lg text-on-surface">GitUni</span>
      ) : null}
    </Link>
  );
}
