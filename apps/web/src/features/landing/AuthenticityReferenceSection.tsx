import { Award, CheckCircle2, ShieldCheck } from "lucide-react";
import { JUDGING_RULE_REFERENCES } from "./landingData";

function AuthenticityTableHeader() {
  return (
    <thead>
      <tr className="border-b border-outline-variant bg-surface-container/70 text-left font-mono text-[11px] uppercase tracking-wider text-on-surface-variant">
        <th className="py-3 px-4">Metric &amp; Category</th>
        <th className="py-3 px-4">Healthy Range</th>
        <th className="py-3 px-4">Poor Threshold</th>
        <th className="py-3 px-4 text-right">Weight</th>
        <th className="py-3 px-4">Authoritative Reference</th>
      </tr>
    </thead>
  );
}

function AuthenticityTableBody() {
  return (
    <tbody className="divide-y divide-outline-variant/70">
      {JUDGING_RULE_REFERENCES.map((row) => (
        <tr key={row.metric} className="hover:bg-surface-container-high/70 transition-colors">
          <td className="py-3 px-4">
            <div className="font-title font-semibold text-on-surface">{row.metric}</div>
            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-surface-container font-mono text-[10px] text-on-surface-variant">
              {row.category}
            </span>
          </td>
          <td className="py-3 px-4">
            <span className="inline-flex px-2 py-0.5 rounded bg-success-container text-on-success-container border border-success/40 font-mono text-xs font-medium">
              {row.healthyRange}
            </span>
          </td>
          <td className="py-3 px-4">
            <span className="inline-flex px-2 py-0.5 rounded bg-error-container text-on-error-container border border-error/40 font-mono text-xs font-medium">
              {row.poorThreshold}
            </span>
          </td>
          <td className="py-3 px-4 text-right font-mono text-sm font-bold text-primary tabular-nums">{row.weight}</td>
          <td className="py-3 px-4 font-body text-xs text-on-surface-variant">{row.reference}</td>
        </tr>
      ))}
    </tbody>
  );
}

function AuthenticityTableFooter() {
  return (
    <tfoot>
      <tr className="border-t-2 border-outline-variant bg-surface-container/60 font-mono text-xs">
        <td colSpan={3} className="py-3.5 px-4 text-on-surface">
          <span className="font-bold">Grading Scale:</span>{" "}
          <span className="text-success font-semibold">Good (75–100)</span> ·{" "}
          <span className="text-warning font-semibold">Average (50–74)</span> ·{" "}
          <span className="text-error font-semibold">Bad (1–49)</span>
        </td>
        <td className="py-3.5 px-4 text-right font-bold text-primary tabular-nums">100%</td>
        <td className="py-3.5 px-4 text-on-surface-variant">Deterministic AST &amp; Tarjan SCC Evaluator (v1.0.1)</td>
      </tr>
    </tfoot>
  );
}

export function AuthenticityReferenceSection() {
  return (
    <section id="authenticity" className="py-14 px-4 sm:px-6 bg-surface border-b border-outline-variant">
      <div className="max-w-[1320px] mx-auto space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-primary font-semibold">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              Authentic &amp; Peer-Reviewed Methodology
            </span>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
              How every repository is judged — transparent rules &amp; references
            </h2>
            <p className="font-body text-sm text-on-surface-variant">
              No black-box heuristics or synthetic numbers. Every 1–100 score is computed from 10 weighted static-analysis rules anchored to published software-engineering standards.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-success-container text-on-success-container font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              100% Real AST Math
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface">
              <Award className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              10 Academic &amp; Industry Citations
            </span>
          </div>
        </div>
        <div className="rounded-2xl border border-outline-variant bg-surface-container-lowest shadow-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <AuthenticityTableHeader />
              <AuthenticityTableBody />
              <AuthenticityTableFooter />
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
