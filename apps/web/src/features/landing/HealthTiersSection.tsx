import Link from "next/link";
import { Badge } from "@/components/ui/Primitives";
import { HEALTH_TIERS } from "./landingData";

export interface HealthTiersSectionProps {
  readonly id?: string;
}

export function HealthTiersSection({ id = "classification" }: HealthTiersSectionProps) {
  return (
    <section id={id} className="py-14 px-4 sm:px-6 border-y border-outline-variant bg-surface-container-lowest">
      <div className="max-w-[1280px] mx-auto flex flex-col gap-8">
        <div className="flex flex-col gap-2 max-w-2xl">
          <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
            Architecture health roadmap
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            GitUni turns static AST thresholds and typed dependency graphs into explainable
            architecture diagrams and GNN-ready graph datasets for Weak, Average, and Good classification.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {HEALTH_TIERS.map((item) => (
            <article key={item.tier} className="rounded-md bg-surface border border-outline-variant p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <Badge tone={item.tone}>{item.tier}</Badge>
              </div>
              <h3 className="font-title text-title-lg text-on-surface">{item.title}</h3>
              <p className="font-body text-body-md text-on-surface-variant">{item.summary}</p>
              <ul className="mt-auto pt-2 space-y-1.5 border-t border-outline-variant">
                {item.indicators.map((ind) => (
                  <li key={ind} className="font-mono text-mono-sm text-on-surface-variant">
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
    <footer className="py-8 px-4 sm:px-6 bg-surface border-t border-outline-variant">
      <div className="max-w-[1280px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-body-sm text-on-surface-variant">
        <p>© {year} GitUni · Evidence-Based Repository Architecture Analysis</p>
        <div className="flex items-center gap-5">
          <Link href="/login" className="hover:text-on-surface">Sign in</Link>
          <Link href="/register" className="hover:text-on-surface">Create account</Link>
        </div>
      </div>
    </footer>
  );
}
