import type { MetricCardItem } from "./landingData";
import { LANDING_METRICS_ROW_1, LANDING_METRICS_ROW_2 } from "./landingData";

export interface MetricTileProps {
  readonly item: MetricCardItem;
}

function MetricTile({ item }: MetricTileProps) {
  const tagColor = item.tagTone === "primary" ? "text-primary" : "text-secondary";
  return (
    <article className="h-full rounded-md bg-surface-container-lowest border border-outline-variant p-5 flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-title text-title-md text-on-surface">{item.title}</h3>
        <span className={`font-mono text-mono-sm ${tagColor}`}>{item.tag}</span>
      </div>
      <span className="font-mono text-mono-lg text-on-surface tabular-nums">
        {item.sampleValue}
      </span>
      <p className="font-body text-body-sm text-on-surface-variant">{item.description}</p>
    </article>
  );
}

export interface MetricsGridSectionProps {
  readonly id?: string;
}

export function MetricsGridSection({ id = "metrics" }: MetricsGridSectionProps) {
  return (
    <section id={id} className="py-14 px-4 sm:px-6">
      <div className="max-w-[1280px] mx-auto flex flex-col gap-8">
        <div className="flex flex-col gap-2 max-w-2xl">
          <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
            Code-quality &amp; structural metrics
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            Every repository scan computes deterministic static AST and graph-level metrics
            across Next.js and TypeScript modules without executing your code.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          {LANDING_METRICS_ROW_1.map((item) => (
            <MetricTile key={item.title} item={item} />
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-stretch">
          {LANDING_METRICS_ROW_2.map((item) => (
            <MetricTile key={item.title} item={item} />
          ))}
        </div>
      </div>
    </section>
  );
}
