import { Cpu, GitFork, Layers, Shapes } from "lucide-react";
import { DIAGRAM_CATEGORIES, PIPELINE_STEPS } from "./landingData";

const STEP_ICONS = [GitFork, Cpu, Shapes, Layers] as const;

function PipelineSection() {
  return (
    <section id="pipeline" className="py-14 px-4 sm:px-6 border-b border-outline-variant bg-surface">
      <div className="max-w-[1320px] mx-auto flex flex-col gap-8">
        <div className="flex flex-col gap-2 max-w-2xl">
          <span className="font-mono text-xs uppercase tracking-wider text-primary font-semibold">Deterministic Pipeline</span>
          <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
            From GitHub URL to full architecture intelligence
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            Every commit snapshot runs through four reproducible static stages and persists directly to PostgreSQL so revisiting diagrams is instant.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {PIPELINE_STEPS.map((item, index) => {
            const Icon = STEP_ICONS[index] ?? Cpu;
            return (
              <article key={item.step} className="rounded-lg bg-surface-container-lowest border border-outline-variant p-5 flex flex-col gap-3 shadow-card hover:border-primary/50 transition-colors">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-primary-container text-primary">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-xs font-bold text-on-surface-variant">{item.step}</span>
                </div>
                <h3 className="font-title text-title-md text-on-surface">{item.title}</h3>
                <span className="self-start px-2 py-0.5 rounded bg-surface-container font-mono text-[11px] text-secondary font-medium">
                  {item.badge}
                </span>
                <p className="font-body text-body-sm text-on-surface-variant">{item.description}</p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function DiagramsShowcaseSection() {
  return (
    <section id="diagrams" className="py-14 px-4 sm:px-6 border-b border-outline-variant bg-surface-container-lowest">
      <div className="max-w-[1320px] mx-auto flex flex-col gap-8">
        <div className="flex flex-col gap-2 max-w-2xl">
          <span className="font-mono text-xs uppercase tracking-wider text-primary font-semibold">17 Visual Blueprints</span>
          <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
            Auto-fit diagrams tailored for Next.js &amp; TypeScript
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            Switch seamlessly between Mermaid (GitDiagram style) and interactive graph mode with one-click auto-fit, SVG/PNG export, and click-to-inspect source nodes.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {DIAGRAM_CATEGORIES.map((cat) => (
            <article key={cat.title} className="rounded-lg bg-surface border border-outline-variant p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-title text-title-lg text-on-surface">{cat.title}</h3>
                <span className="px-2.5 py-0.5 rounded-full bg-primary-container text-on-primary-container font-mono text-[11px] font-semibold">
                  {cat.count}
                </span>
              </div>
              <p className="font-body text-body-sm text-on-surface-variant">{cat.description}</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {cat.codes.map((code) => (
                  <span key={code} className="px-2 py-1 rounded bg-surface-container-lowest border border-outline-variant font-mono text-[11px] text-on-surface">
                    {code}
                  </span>
                ))}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function PipelineAndDiagramsSection() {
  return (
    <>
      <PipelineSection />
      <DiagramsShowcaseSection />
    </>
  );
}
