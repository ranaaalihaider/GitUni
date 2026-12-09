"use client";

import type { DiagramDefinitionV1 } from "@gituni/contracts";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import { MermaidDiagramCanvas } from "@/features/diagrams/MermaidDiagramCanvas";
import type { EvidenceRequest } from "@/features/analysis/EvidenceModal";
import type { ArchitectureWikiModel } from "@/lib/wiki/synthesize";

export function OverviewSection(props: {
  readonly wiki: ArchitectureWikiModel;
  readonly overviewDiagram: DiagramDefinitionV1 | null;
  readonly onOpenFile: (path: string) => void;
}) {
  const { wiki, overviewDiagram, onOpenFile } = props;
  return (
    <div className="space-y-5">
      <Card elevated className="p-6 space-y-3 border-l-4 border-l-primary">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="secondary">DeepWiki + ArchMap</Badge>
          <Badge tone="neutral">{wiki.routerProfile}</Badge>
          <Badge tone="success">Grade {wiki.metrics.techDebtRating}</Badge>
        </div>
        <h2 className="font-headline text-headline-sm text-on-surface">Executive Architecture Blueprint</h2>
        <p className="text-body-md text-on-surface-variant leading-relaxed">{wiki.summaryText}</p>
      </Card>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {wiki.layers.map((l) => (
          <Card key={l.layer} interactive className="p-4 border-t-2 border-t-secondary space-y-1.5">
            <div className="flex items-center justify-between"><span className="font-mono text-label-md uppercase text-on-surface">{l.layer}</span><Badge tone="secondary" mono>{l.sharePct}%</Badge></div>
            <div className="font-mono text-title-lg text-on-surface tabular-nums">{l.fileCount} files</div>
            <p className="text-body-sm text-on-surface-variant">Allowed → {l.allowedTargets.join(", ")}</p>
          </Card>
        ))}
      </div>
      {overviewDiagram?.status === "available" && overviewDiagram.nodes.length > 0 ? (
        <div className="space-y-2">
          <h3 className="font-title text-title-md text-on-surface">Interactive System Blueprint (Mermaid Engine)</h3>
          <MermaidDiagramCanvas definition={overviewDiagram} onSelectNode={(_id, sids) => { if (sids[0]) onOpenFile(sids[0]); }} />
        </div>
      ) : null}
    </div>
  );
}

export function SubsystemsSection({ wiki, onOpenFile }: { readonly wiki: ArchitectureWikiModel; readonly onOpenFile: (path: string) => void }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {wiki.subsystems.map((sub) => (
        <Card key={sub.id} interactive className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-mono text-title-md text-on-surface">{sub.name}</h3>
            <div className="flex items-center gap-1.5">
              <Badge tone="secondary">{sub.primaryLayer}</Badge>
              <Badge tone="neutral" mono>I={sub.instabilityAvg}</Badge>
              {sub.violationCount > 0 ? <Badge tone="error">{sub.violationCount} viol</Badge> : null}
            </div>
          </div>
          <p className="text-body-sm text-on-surface-variant">{sub.fileCount} files · {sub.totalLoc.toLocaleString()} LOC · Depends on {sub.dependsOn.length} · Used by {sub.dependedBy.length}</p>
          {sub.keySymbols.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {sub.keySymbols.slice(0, 8).map((s) => <span key={s} className="px-2 py-0.5 rounded bg-surface border border-outline-variant font-mono text-[11px] text-on-surface-variant">{s}</span>)}
            </div>
          ) : null}
          <div className="space-y-1 pt-1 border-t border-outline-variant/60">
            {sub.keyFiles.map((f) => (
              <button key={f.path} type="button" onClick={() => onOpenFile(f.path)} className="w-full text-left flex items-center justify-between gap-2 py-1 px-2 rounded hover:bg-surface font-mono text-mono-sm text-secondary">
                <span className="truncate">{f.path}</span>
                <span className="text-on-surface-variant shrink-0">{f.loc} LOC {f.isGod ? "· GOD" : f.isHub ? "· HUB" : ""}</span>
              </button>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

export function EntryPointsSection({ wiki, onOpenFile }: { readonly wiki: ArchitectureWikiModel; readonly onOpenFile: (path: string) => void }) {
  return (
    <Card className="overflow-hidden">
      <div className="p-4 border-b border-outline-variant/80 flex items-center justify-between">
        <div>
          <h2 className="font-title text-title-lg text-on-surface">Arkit Entry Points &amp; Route Handlers ({wiki.entryPoints.length})</h2>
          <p className="text-body-sm text-on-surface-variant">Click any entry point to inspect live source code from GitHub.</p>
        </div>
      </div>
      <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
        <table className="w-full text-left text-body-sm border-collapse">
          <thead className="bg-surface border-b border-outline-variant text-label-sm text-on-surface-variant sticky top-0">
            <tr><th className="px-4 py-2.5">File</th><th className="px-4 py-2.5">Role</th><th className="px-4 py-2.5">Zone</th><th className="px-4 py-2.5">LOC</th><th className="px-4 py-2.5">Outgoing</th></tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/70">
            {wiki.entryPoints.map((e) => (
              <tr key={e.path} className="hover:bg-surface/70">
                <td className="px-4 py-2.5 font-mono"><button type="button" onClick={() => onOpenFile(e.path)} className="text-secondary hover:underline text-left">{e.path}</button></td>
                <td className="px-4 py-2.5"><Badge tone="neutral">{e.role}</Badge></td>
                <td className="px-4 py-2.5"><Badge tone={e.zone === "server" ? "secondary" : e.zone === "client" ? "warning" : "neutral"}>{e.zone}</Badge></td>
                <td className="px-4 py-2.5 font-mono">{e.loc}</td>
                <td className="px-4 py-2.5 font-mono">{e.outgoingCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function DataAndContractsSection(props: {
  readonly wiki: ArchitectureWikiModel;
  readonly classDiagram: DiagramDefinitionV1 | null;
  readonly erDiagram: DiagramDefinitionV1 | null;
  readonly onOpenFile: (path: string) => void;
}) {
  const { wiki, classDiagram, erDiagram, onOpenFile } = props;
  return (
    <div className="space-y-5">
      {erDiagram?.status === "available" && erDiagram.nodes.length > 0 ? (
        <div className="space-y-2">
          <h3 className="font-title text-title-lg text-on-surface">Database Schema ER Diagram ({wiki.schemaEntityCount} entities)</h3>
          <MermaidDiagramCanvas definition={erDiagram} onSelectNode={(_id, sids) => { if (sids[0]) onOpenFile(sids[0]); }} />
        </div>
      ) : (
        <Alert tone="info">No Prisma, SQL, Drizzle, TypeORM, Sequelize, or Mongoose schema models found in this snapshot.</Alert>
      )}
      {classDiagram?.status === "available" && classDiagram.nodes.length > 0 ? (
        <div className="space-y-2">
          <h3 className="font-title text-title-lg text-on-surface">UML Class &amp; Interface Contracts ({wiki.topClassesAndInterfaces.length}+ symbols)</h3>
          <MermaidDiagramCanvas definition={classDiagram} onSelectNode={(_id, sids) => { if (sids[0]) onOpenFile(sids[0]); }} />
        </div>
      ) : null}
    </div>
  );
}

export function RisksAndGuardrailsSection({ wiki, onOpenEvidence }: { readonly wiki: ArchitectureWikiModel; readonly onOpenEvidence: (req: EvidenceRequest) => void }) {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="p-5 space-y-2.5">
          <h3 className="font-title text-title-md text-on-surface">Architectural Hubs ({wiki.hubs.length})</h3>
          {wiki.hubs.length === 0 ? <p className="text-body-sm text-on-surface-variant">No high-centrality hubs flagged.</p> : wiki.hubs.map((h) => (
            <button key={h.id} type="button" onClick={() => onOpenEvidence({ path: h.path, startLine: 1, endLine: 40, title: h.path })} className="w-full flex justify-between py-1 px-2 rounded hover:bg-surface font-mono text-mono-sm text-secondary">
              <span className="truncate">{h.path}</span><span className="text-on-surface-variant">{h.loc} LOC</span>
            </button>
          ))}
        </Card>
        <Card className="p-5 space-y-2.5">
          <h3 className="font-title text-title-md text-on-surface">God Modules ({wiki.godModules.length})</h3>
          {wiki.godModules.length === 0 ? <p className="text-body-sm text-on-surface-variant">Zero God modules detected.</p> : wiki.godModules.map((g) => (
            <button key={g.id} type="button" onClick={() => onOpenEvidence({ path: g.path, startLine: 1, endLine: 40, title: g.path })} className="w-full flex justify-between py-1 px-2 rounded hover:bg-surface font-mono text-mono-sm text-error">
              <span className="truncate">{g.path}</span><span>{g.loc} LOC</span>
            </button>
          ))}
        </Card>
      </div>
      <Card className="p-5 space-y-3">
        <h3 className="font-title text-title-md text-on-surface">Top Architectural Violations &amp; High Risks ({wiki.topViolations.length})</h3>
        {wiki.topViolations.length === 0 ? <Alert tone="success">Zero architectural layer violations detected.</Alert> : (
          <ul className="divide-y divide-outline-variant/70 text-body-sm">
            {wiki.topViolations.map((v) => (
              <li key={v.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2"><Badge tone={v.severity === "critical" || v.severity === "high" ? "error" : "warning"}>{v.rule_id}</Badge><span className="font-medium text-on-surface">{v.title}</span></div>
                  <p className="text-on-surface-variant">{v.message}</p>
                </div>
                {v.path ? <button type="button" onClick={() => onOpenEvidence({ path: v.path!, startLine: v.line_start ?? 1, endLine: (v.line_end ?? v.line_start ?? 1) + 20, title: `${v.rule_id} · ${v.path}` })} className="font-mono text-mono-sm text-secondary hover:underline">{v.path}:{v.line_start ?? 1}</button> : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
