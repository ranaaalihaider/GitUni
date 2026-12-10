import Link from "next/link";
import { BRAND_ASSETS } from "@/config/brand.config";

export interface BrandMarkProps {
  readonly size?: number;
  readonly className?: string;
}

/**
 * Single-source dual-theme GitUni mark backed by `apps/web/public/brand/`.
 * Replacing `logo-light.*` or `logo-dark.*` updates every navbar, sidebar,
 * landing page, auth screen, and browser favicon automatically.
 */
export function BrandMark({ size = 30, className = "" }: BrandMarkProps) {
  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center shrink-0 rounded-lg overflow-hidden ${className}`}
    >
      <img
        src={BRAND_ASSETS.lightLogo}
        alt=""
        width={size}
        height={size}
        className="block dark:hidden w-full h-full object-cover scale-[1.22]"
      />
      <img
        src={BRAND_ASSETS.darkLogo}
        alt=""
        width={size}
        height={size}
        className="hidden dark:block w-full h-full object-cover scale-[1.22]"
      />
    </span>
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
      aria-label={`${BRAND_ASSETS.name} home`}
      className="inline-flex items-center gap-2.5 text-on-surface shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-md"
    >
      <BrandMark size={size} />
      {showWordmark ? (
        <span className="font-headline text-title-lg font-extrabold tracking-tight text-on-surface">
          Git<span className="text-primary">Uni</span>
        </span>
      ) : null}
    </Link>
  );
}
