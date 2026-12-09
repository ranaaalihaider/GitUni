import type { MetricCardItem } from "./landingData";
import { LANDING_METRICS_ROW_1, LANDING_METRICS_ROW_2 } from "./landingData";

export interface MetricTileProps {
  readonly item: MetricCardItem;
}

function MetricTile({ item }: MetricTileProps) {
  const tagColor = item.tagTone === "primary" ? "text-primary bg-primary-container/60" : "text-secondary bg-secondary-container/70";
  return (
    <article className="h-full rounded-lg bg-surface-container-lowest border border-outline-variant p-5 flex flex-col justify-between gap-3 shadow-card hover:border-primary/45 transition-colors">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-title text-title-md text-on-surface">{item.title}</h3>
        <span className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded ${tagColor}`}>{item.tag}</span>
      </div>
      <span className="font-mono text-2xl font-bold text-on-surface tabular-nums">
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
    <section id={id} className="py-14 px-4 sm:px-6 bg-surface">
      <div className="max-w-[1320px] mx-auto flex flex-col gap-8">
        <div className="flex flex-col gap-2 max-w-2xl">
          <span className="font-mono text-xs uppercase tracking-wider text-primary font-semibold">Research-Backed Metrics</span>
          <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
            Code-quality &amp; structural telemetry
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            Every repository scan computes deterministic static AST and graph-level metrics benchmarked against McCabe, SonarSource, Newman-Girvan, and Clean Architecture thresholds.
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
