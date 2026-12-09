"use client";

import { useMemo, useState } from "react";
import { BookOpen, Check, Copy, Database, Download, FileCode2, Layers, Route, Search, ShieldAlert } from "lucide-react";
import type { DiagramDefinitionV1 } from "@gituni/contracts";
import { Badge, Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import { EvidenceModal, type EvidenceRequest } from "@/features/analysis/EvidenceModal";
import type { ArchitectureWikiModel } from "@/lib/wiki/synthesize";
import { DataAndContractsSection, EntryPointsSection, OverviewSection, RisksAndGuardrailsSection, SubsystemsSection } from "./WikiSections";

export interface ArchitectureWikiWorkspaceProps {
  readonly snapshotId: string;
  readonly wiki: ArchitectureWikiModel;
  readonly archMapMarkdown: string;
  readonly overviewDiagram: DiagramDefinitionV1 | null;
  readonly classDiagram: DiagramDefinitionV1 | null;
  readonly erDiagram: DiagramDefinitionV1 | null;
}

type WikiChapter = "overview" | "subsystems" | "entrypoints" | "data" | "risks" | "archmap";

const CHAPTERS: ReadonlyArray<{ readonly id: WikiChapter; readonly label: string; readonly icon: typeof BookOpen }> = [
  { id: "overview", label: "System Blueprint", icon: BookOpen },
  { id: "subsystems", label: "Subsystems & Modules", icon: Layers },
  { id: "entrypoints", label: "Entry Points & Routes", icon: Route },
  { id: "data", label: "Data & Class Contracts", icon: Database },
  { id: "risks", label: "Guardrails & Hotspots", icon: ShieldAlert },
  { id: "archmap", label: "ArchMap AI Context", icon: FileCode2 },
];

function buildSearchHits(wiki: ArchitectureWikiModel, rawQuery: string) {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  const hits: Array<{ readonly kind: string; readonly label: string; readonly detail: string; readonly path?: string }> = [];
  for (const s of wiki.subsystems) {
    if (s.name.toLowerCase().includes(q) || s.primaryLayer.includes(q) || s.keySymbols.some((k) => k.toLowerCase().includes(q))) {
      hits.push({ kind: "Subsystem", label: s.name, detail: `${s.fileCount} files · ${s.primaryLayer} · I=${s.instabilityAvg}`, path: s.keyFiles[0]?.path });
    }
  }
  for (const e of wiki.entryPoints) {
    if (e.path.toLowerCase().includes(q) || e.role.includes(q)) hits.push({ kind: "Entry Point", label: e.path, detail: `${e.role} (${e.zone} zone)`, path: e.path });
  }
  for (const c of wiki.topClassesAndInterfaces) {
    if (c.name.toLowerCase().includes(q) || c.path.toLowerCase().includes(q)) hits.push({ kind: c.kind, label: c.name, detail: c.path, path: c.path });
  }
  for (const m of wiki.schemaEntities) {
    if (m.name.toLowerCase().includes(q) || m.orm.includes(q)) hits.push({ kind: "DB Model", label: m.name, detail: `${m.orm} · ${m.fieldCount} fields`, path: m.sourcePath });
  }
  return hits.slice(0, 12);
}

function ArchMapExportSection(props: { readonly snapshotId: string; readonly markdown: string; readonly copied: boolean; readonly onCopy: () => void }) {
  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-title text-title-lg text-on-surface">ArchMap `ARCHITECTURE.md` (AI Agent &amp; Onboarding Context)</h2>
          <p className="text-body-sm text-on-surface-variant">Paste into Cursor, Claude, or Antigravity so coding agents respect your exact layers, stability boundaries, and hotspots.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={props.onCopy}>
            {props.copied ? <Check className="w-4 h-4 text-primary" /> : <Copy className="w-4 h-4" />}{props.copied ? "Copied" : "Copy Markdown"}
          </Button>
          <a href={`/api/analyses/${props.snapshotId}/architecture-md`} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-primary text-on-primary shadow-btn-primary text-label-md hover:bg-[#15692d]">
            <Download className="w-3.5 h-3.5" aria-hidden="true" />Download ARCHITECTURE.md
          </a>
        </div>
      </div>
      <pre className="p-4 rounded-xl bg-inverse-surface text-inverse-on-surface font-mono text-mono-sm overflow-x-auto max-h-[540px] whitespace-pre-wrap">{props.markdown}</pre>
    </Card>
  );
}

function WikiChapterSidebar({ active, onSelect }: { readonly active: WikiChapter; readonly onSelect: (c: WikiChapter) => void }) {
  return (
    <aside className="space-y-1.5">
      <div className="px-1 pb-1 text-label-sm uppercase tracking-wide text-on-surface-variant">Wiki Chapters</div>
      {CHAPTERS.map(({ id, label, icon: Icon }) => {
        const selected = id === active;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelect(id)}
            className={`w-full text-left px-3.5 py-2.5 rounded-lg flex items-center gap-2.5 transition-all ${
              selected ? "bg-primary text-on-primary shadow-card-hover font-semibold" : "bg-surface-container-lowest shadow-card text-on-surface-variant hover:text-on-surface hover:shadow-card-hover"
            }`}
          >
            <Icon className={`w-4 h-4 shrink-0 ${selected ? "text-on-primary" : "text-primary"}`} aria-hidden="true" />
            <span className="text-label-lg">{label}</span>
          </button>
        );
      })}
    </aside>
  );
}

export function ArchitectureWikiWorkspace(props: ArchitectureWikiWorkspaceProps) {
  const [chapter, setChapter] = useState<WikiChapter>("overview");
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const [evidence, setEvidence] = useState<EvidenceRequest | null>(null);
  const hits = useMemo(() => buildSearchHits(props.wiki, query), [props.wiki, query]);
  const openFile = (path: string) => setEvidence({ path, startLine: 1, endLine: 50, title: path });

  function handleCopyMd() {
    void navigator.clipboard.writeText(props.archMapMarkdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-5">
      <WikiChapterSidebar active={chapter} onSelect={setChapter} />
      <div className="space-y-4 min-w-0">
        <Card className="p-3.5 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ask / search architecture (module, route, class, DB model, layer)…" aria-label="Search architecture wiki" className="w-full h-9 pl-9 pr-3 rounded-lg bg-surface border border-outline-variant text-body-sm focus:outline-none focus:ring-2 focus:ring-secondary/40" />
          </div>
          {hits.length > 0 ? (
            <div className="divide-y divide-outline-variant/60 border border-outline-variant/80 rounded-lg bg-surface-container-lowest">
              {hits.map((h, i) => (
                <button key={`${h.label}-${i}`} type="button" onClick={() => { if (h.path) openFile(h.path); }} className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-surface">
                  <div className="flex items-center gap-2 min-w-0"><Badge tone="secondary">{h.kind}</Badge><span className="font-mono text-mono-sm text-on-surface truncate">{h.label}</span></div>
                  <span className="text-body-sm text-on-surface-variant shrink-0">{h.detail}</span>
                </button>
              ))}
            </div>
          ) : null}
        </Card>
        {chapter === "overview" ? <OverviewSection wiki={props.wiki} overviewDiagram={props.overviewDiagram} onOpenFile={openFile} /> : null}
        {chapter === "subsystems" ? <SubsystemsSection wiki={props.wiki} onOpenFile={openFile} /> : null}
        {chapter === "entrypoints" ? <EntryPointsSection wiki={props.wiki} onOpenFile={openFile} /> : null}
        {chapter === "data" ? <DataAndContractsSection wiki={props.wiki} classDiagram={props.classDiagram} erDiagram={props.erDiagram} onOpenFile={openFile} /> : null}
        {chapter === "risks" ? <RisksAndGuardrailsSection wiki={props.wiki} onOpenEvidence={setEvidence} /> : null}
        {chapter === "archmap" ? <ArchMapExportSection snapshotId={props.snapshotId} markdown={props.archMapMarkdown} copied={copied} onCopy={handleCopyMd} /> : null}
      </div>
      <EvidenceModal snapshotId={props.snapshotId} request={evidence} onClose={() => setEvidence(null)} />
    </div>
  );
}
