import { ArrowRight, BookOpen, Cpu, Database, GitFork, Network, Shapes, ShieldCheck } from "lucide-react";
import { DIAGRAM_CATEGORIES, PIPELINE_STEPS } from "./landingData";

const STEP_ICONS = [GitFork, Cpu, Shapes, ShieldCheck] as const;

function DiagramsBentoCard() {
  return (
    <article className="lg:col-span-7 rounded-2xl bg-surface-container-lowest border border-outline-variant p-6 flex flex-col justify-between gap-5 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-primary">
            <Shapes className="w-3.5 h-3.5" aria-hidden="true" />
            17 AUTO-FIT BLUEPRINTS
          </span>
          <h3 className="font-headline text-xl font-bold text-on-surface">
            Architecture diagrams built directly from your AST
          </h3>
          <p className="font-body text-sm text-on-surface-variant">
            Toggle Mermaid (GitDiagram style) and interactive graph mode with one-click auto-fit, SVG/PNG export, and zero fake relationships.
          </p>
        </div>
        <span className="shrink-0 px-2.5 py-1 rounded-full bg-primary-container text-on-primary-container font-mono text-xs font-bold">
          17 Views
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {DIAGRAM_CATEGORIES.map((cat) => (
          <div key={cat.title} className="rounded-xl bg-surface border border-outline-variant/80 p-3.5 space-y-2">
            <div className="flex items-center justify-between font-mono text-xs">
              <span className="font-bold text-on-surface">{cat.title}</span>
              <span className="text-primary font-semibold">{cat.count}</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {cat.codes.map((code) => (
                <span key={code} className="px-1.5 py-0.5 rounded bg-surface-container-lowest border border-outline-variant/70 font-mono text-[10px] text-on-surface-variant">
                  {code}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </article>
  );
}

function GraphAccentBentoCard() {
  return (
    <article className="lg:col-span-5 rounded-2xl bg-header text-[#FAF7F2] dark:text-on-header border border-outline-variant p-6 flex flex-col justify-between gap-5 shadow-elevated">
      <div className="space-y-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-header-active">
          <Network className="w-3.5 h-3.5" aria-hidden="true" />
          TARJAN SCC &amp; LAYER GUARD
        </span>
        <h3 className="font-headline text-xl font-bold text-[#FAF7F2] dark:text-on-header">
          Typed Dependency Graph with GNN-Ready Features
        </h3>
        <p className="font-body text-sm text-[#D6E0F0] dark:text-on-header/75">
          Separates runtime imports from type-only edges, resolves barrel re-exports, detects circular SCC rings, and flags cross-layer violations.
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-xl bg-header-subtle border border-[#2D4270] dark:border-on-header/10 p-3 text-center">
          <div className="font-mono text-xl font-bold text-[#FFD166] dark:text-header-active tabular-nums">89</div>
          <div className="font-mono text-[10px] text-[#D6E0F0] dark:text-on-header/70 mt-0.5">Node Features</div>
        </div>
        <div className="rounded-xl bg-header-subtle border border-[#2D4270] dark:border-on-header/10 p-3 text-center">
          <div className="font-mono text-xl font-bold text-[#FFD166] dark:text-header-active tabular-nums">55</div>
          <div className="font-mono text-[10px] text-[#D6E0F0] dark:text-on-header/70 mt-0.5">Repo Vectors</div>
        </div>
        <div className="rounded-xl bg-header-subtle border border-[#2D4270] dark:border-on-header/10 p-3 text-center">
          <div className="font-mono text-xl font-bold text-[#FFD166] dark:text-header-active tabular-nums">100%</div>
          <div className="font-mono text-[10px] text-[#D6E0F0] dark:text-on-header/70 mt-0.5">Deterministic</div>
        </div>
      </div>
    </article>
  );
}

function CacheBentoCard() {
  return (
    <article className="lg:col-span-5 rounded-2xl bg-surface-container-lowest border border-outline-variant p-6 flex flex-col justify-between gap-4 shadow-card">
      <div className="space-y-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-secondary">
          <Database className="w-3.5 h-3.5" aria-hidden="true" />
          COMMIT-SHA PERSISTENCE
        </span>
        <h3 className="font-headline text-xl font-bold text-on-surface">Analyze once. Reload in 0 ms.</h3>
        <p className="font-body text-sm text-on-surface-variant">
          Every commit snapshot saves its graph, all 17 diagrams, quality scorecard, and AI summary to PostgreSQL — plus one-click full deletion when you want a clean slate.
        </p>
      </div>
      <div className="flex flex-wrap gap-2 font-mono text-[11px]">
        <span className="px-2.5 py-1 rounded-md bg-success-container text-on-success-container font-semibold">✓ Saved per commit SHA</span>
        <span className="px-2.5 py-1 rounded-md bg-surface-container text-on-surface-variant">Instant diagram switch</span>
      </div>
    </article>
  );
}

function WikiBentoCard() {
  return (
    <article className="lg:col-span-7 rounded-2xl bg-surface-container-lowest border border-outline-variant p-6 flex flex-col justify-between gap-4 shadow-card">
      <div className="space-y-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-primary">
          <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
          DEEPWIKI &amp; AI EXECUTIVE BRIEF
        </span>
        <h3 className="font-headline text-xl font-bold text-on-surface">Actionable 3-part architecture breakdown</h3>
        <p className="font-body text-sm text-on-surface-variant">
          Pairs an interactive ArchMap &amp; DeepWiki with a commit-cached AI summary citing exact repo numbers — with an explicit Regenerate button when you want fresh wording.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-mono text-xs">
        <div className="rounded-xl p-3 bg-primary-container/50 border border-primary/25">
          <div className="font-bold text-primary">1. Verdict Breakdown</div>
          <div className="text-[11px] text-on-surface-variant mt-1">Explains exact 1–100 score drivers</div>
        </div>
        <div className="rounded-xl p-3 bg-success-container/50 border border-success/25">
          <div className="font-bold text-success">2. Key Strengths</div>
          <div className="text-[11px] text-on-surface-variant mt-1">Highlights cleanest modules &amp; layers</div>
        </div>
        <div className="rounded-xl p-3 bg-warning-container/50 border border-warning/25">
          <div className="font-bold text-warning">3. Priority Fixes</div>
          <div className="text-[11px] text-on-surface-variant mt-1">Ranks highest-weight point gains</div>
        </div>
      </div>
    </article>
  );
}

function CacheAndWikiBentoRow() {
  return (
    <>
      <CacheBentoCard />
      <WikiBentoCard />
    </>
  );
}

function PipelineRailSection() {
  return (
    <section id="pipeline" className="py-12 px-4 sm:px-6 border-b border-outline-variant bg-surface-container-lowest">
      <div className="max-w-[1320px] mx-auto space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <span className="font-mono text-xs uppercase tracking-wider text-primary font-semibold">How It Works</span>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface mt-1">
              Four deterministic stages, zero code execution
            </h2>
          </div>
          <span className="font-mono text-xs text-on-surface-variant">Reproducible static AST + Graph pipeline</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {PIPELINE_STEPS.map((item, idx) => {
            const Icon = STEP_ICONS[idx] ?? Cpu;
            return (
              <div key={item.step} className="relative rounded-xl bg-surface border border-outline-variant p-4 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <div className="inline-flex items-center gap-2">
                    <span className="w-8 h-8 rounded-full bg-primary text-on-primary font-mono text-xs font-bold inline-flex items-center justify-center">
                      {item.step}
                    </span>
                    <Icon className="w-4 h-4 text-primary" aria-hidden="true" />
                  </div>
                  {idx < PIPELINE_STEPS.length - 1 ? (
                    <ArrowRight className="hidden md:block w-4 h-4 text-outline-variant" aria-hidden="true" />
                  ) : null}
                </div>
                <h3 className="font-title text-title-md text-on-surface">{item.title}</h3>
                <p className="font-body text-xs text-on-surface-variant leading-relaxed">{item.description}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function PipelineAndDiagramsSection() {
  return (
    <>
      <section id="features" className="py-12 px-4 sm:px-6 border-b border-outline-variant bg-surface">
        <div className="max-w-[1320px] mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <span className="font-mono text-xs uppercase tracking-wider text-primary font-semibold">Platform Capabilities</span>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface mt-1">
                Built for deep codebase clarity
              </h2>
            </div>
            <p className="font-body text-sm text-on-surface-variant max-w-md">
              Everything computed statically from your real TypeScript AST, module imports, and database schemas.
            </p>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <DiagramsBentoCard />
            <GraphAccentBentoCard />
            <CacheAndWikiBentoRow />
          </div>
        </div>
      </section>
      <PipelineRailSection />
    </>
  );
}
