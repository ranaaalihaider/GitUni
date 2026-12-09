import Link from "next/link";
import { Badge } from "@/components/ui/Primitives";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { HEALTH_TIERS } from "./landingData";

export interface HealthTiersSectionProps {
  readonly id?: string;
}

const ACCENT_BORDER: Readonly<Record<"error" | "warning" | "success", string>> = {
  error: "border-t-error",
  warning: "border-t-warning",
  success: "border-t-success",
};

export function HealthTiersSection({ id = "classification" }: HealthTiersSectionProps) {
  return (
    <section id={id} className="py-12 px-4 sm:px-6 border-b border-outline-variant bg-surface-container-lowest">
      <div className="max-w-[1320px] mx-auto flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <span className="font-mono text-xs uppercase tracking-wider text-primary font-semibold">Repository Verdicts</span>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface mt-1">
              Good, Average &amp; Bad classification bands
            </h2>
          </div>
          <p className="font-body text-sm text-on-surface-variant max-w-md">
            Click any repository rating badge in your workspace to inspect the full 10-rule table and AI breakdown.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {HEALTH_TIERS.map((item) => (
            <article key={item.tier} className={`rounded-xl bg-surface border border-outline-variant border-t-4 ${ACCENT_BORDER[item.tone]} p-5 flex flex-col gap-3 shadow-card`}>
              <div className="flex items-center justify-between gap-2">
                <Badge tone={item.tone}>{item.tier}</Badge>
                <span className="font-mono text-xs font-bold text-on-surface tabular-nums">{item.range}</span>
              </div>
              <h3 className="font-title text-title-lg text-on-surface">{item.title}</h3>
              <p className="font-body text-sm text-on-surface-variant">{item.summary}</p>
              <ul className="mt-auto pt-3 space-y-1.5 border-t border-outline-variant">
                {item.indicators.map((ind) => (
                  <li key={ind} className="font-mono text-xs text-on-surface-variant">
                    • {ind}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export interface LandingFooterProps {
  readonly year?: number;
}

export function LandingFooter({ year = 2026 }: LandingFooterProps) {
  return (
    <footer className="py-8 px-4 sm:px-6 bg-surface">
      <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-body-sm text-on-surface-variant">
        <div className="flex items-center gap-4">
          <BrandLogo href="/" size={26} />
          <span className="hidden sm:inline text-outline-variant">|</span>
          <p className="font-mono text-xs">© {year} Evidence-Based Repository Architecture Analysis</p>
        </div>
        <div className="flex items-center gap-5 font-label text-label-md">
          <a href="#features" className="hover:text-on-surface transition-colors">Capabilities</a>
          <a href="#authenticity" className="hover:text-on-surface transition-colors">Judging Rules</a>
          <Link href="/login" className="hover:text-on-surface transition-colors">Sign in</Link>
          <Link href="/register" className="hover:text-on-surface transition-colors">Create account</Link>
        </div>
      </div>
    </footer>
  );
}
