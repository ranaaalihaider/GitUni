import Link from "next/link";
import { BRAND_ASSETS } from "@/config/brand.config";

export interface BrandMarkProps {
  readonly size?: number;
  readonly surface?: "auto" | "dark";
  readonly className?: string;
}

/**
 * Single-source transparent PNG GitUni symbol mark backed by `apps/web/public/brand/`.
 * - `surface="auto"` switches between `mark-light.png` (Light theme) and `mark-dark.png` (Dark theme).
 * - `surface="dark"` always uses `mark-dark.png` for dark containers like the Navy/Obsidian sidebar.
 */
export function BrandMark({ size = 30, surface = "auto", className = "" }: BrandMarkProps) {
  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
    >
      {surface === "dark" ? (
        <img
          src={BRAND_ASSETS.darkLogo}
          alt={BRAND_ASSETS.name}
          width={size}
          height={size}
          className="block w-full h-full object-contain"
        />
      ) : (
        <>
          <img
            src={BRAND_ASSETS.lightLogo}
            alt={BRAND_ASSETS.name}
            width={size}
            height={size}
            className="block dark:hidden w-full h-full object-contain"
          />
          <img
            src={BRAND_ASSETS.darkLogo}
            alt={BRAND_ASSETS.name}
            width={size}
            height={size}
            className="hidden dark:block w-full h-full object-contain"
          />
        </>
      )}
    </span>
  );
}

export function BrandWordmark({ className = "text-lg" }: { readonly className?: string }) {
  return (
    <span className={`font-headline font-extrabold tracking-tight text-on-surface select-none ${className}`}>
      Git<span className="text-secondary dark:text-primary">Uni</span>
    </span>
  );
}

export interface BrandLogoProps {
  readonly href?: string;
  readonly showWordmark?: boolean;
  readonly size?: number;
}

export function BrandLogo({ href = "/", showWordmark = true, size = 32 }: BrandLogoProps) {
  return (
    <Link
      href={href}
      aria-label={`${BRAND_ASSETS.name} home`}
      className="inline-flex items-center gap-2 text-on-surface shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-md"
    >
      <BrandMark size={size} />
      {showWordmark ? <BrandWordmark className="text-title-lg" /> : null}
    </Link>
  );
}
