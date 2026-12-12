"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Clock,
  ExternalLink,
  KeyRound,
  Loader2,
  Network,
  Play,
  RefreshCw,
  Shapes,
} from "lucide-react";
import type { QualityBadgeSummary } from "@gituni/contracts";
import { Badge, Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import { QualityGradeBadge } from "@/features/quality/QualityGradeBadge";
import { SAMPLE_REPOS } from "@/features/landing/landingData";

export type ExploreTab = "metrics" | "findings" | "secrets" | "graph" | "diagrams";

export const PROGRESS_STAGES = [
  "Resolving public GitHub repository metadata & HEAD commit…",
  "Downloading & safely extracting source archive (ephemeral temp dir)…",
  "Parsing TypeScript AST, complexity metrics & 5-layer secret scan…",
  "Constructing typed dependency graph, Tarjan SCC cycles & layer rules…",
  "Evaluating 10-metric weighted Quality Scorecard & 18 diagrams…",
] as const;

export function ExploreTopBar(props: {
  readonly repoUrl: string;
  readonly loading: boolean;
  readonly onUrlChange: (val: string) => void;
  readonly onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/" className="inline-flex items-center gap-1.5 font-mono text-xs text-on-surface-variant hover:text-primary transition-colors">
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to Home
        </Link>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-lowest border border-outline-variant font-mono text-[11px] text-on-surface-variant">
          <Clock className="w-3 h-3 text-primary" aria-hidden="true" />
          Ephemeral session · Not saved to database ·{" "}
          <Link href="/register" className="text-primary font-semibold hover:underline">Sign up to save history</Link>
        </span>
      </div>
      <form onSubmit={props.onSubmit} className="flex flex-col sm:flex-row gap-2.5 p-1.5 rounded-xl bg-surface-container-lowest border border-outline-variant shadow-card">
        <div className="relative flex-1 flex items-center min-w-0">
          <span className="pl-3 pr-2 font-mono text-xs font-bold text-primary select-none shrink-0">$ gituni analyze</span>
          <input type="text" aria-label="Public GitHub repository URL" value={props.repoUrl} onChange={(e) => props.onUrlChange(e.target.value)} placeholder="https://github.com/owner/repository" className="w-full h-10 pr-3 bg-transparent font-mono text-xs sm:text-mono-md text-on-surface focus:outline-none" />
        </div>
        <Button type="submit" variant="primary" loading={props.loading} className="h-10 px-5 shrink-0">
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          Analyze Public Repo
        </Button>
      </form>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[11px] text-on-surface-variant">Try public repos:</span>
        {SAMPLE_REPOS.map((repo) => (
          <button key={repo} type="button" onClick={() => props.onUrlChange(`https://github.com/${repo}`)} className="font-mono text-[11px] text-on-surface-variant px-2.5 py-0.5 rounded-full bg-surface-container-lowest border border-outline-variant hover:border-primary hover:text-primary transition-colors">
            {repo}
          </button>
        ))}
      </div>
    </div>
  );
}

export function AnalyzingProgressCard({ repoUrl, stageIndex }: { readonly repoUrl: string; readonly stageIndex: number }) {
  return (
    <Card className="p-8 max-w-2xl mx-auto text-center space-y-5">
      <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-primary/10 border border-primary/25 text-primary mx-auto">
        <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h1 className="font-headline text-headline-md text-on-surface">Analyzing Public Repository</h1>
        <p className="font-mono text-xs text-primary break-all">{repoUrl}</p>
      </div>
      <div className="space-y-2 text-left max-w-md mx-auto">
        {PROGRESS_STAGES.map((label, idx) => {
          const done = idx < stageIndex;
          const active = idx === stageIndex;
          return (
            <div key={label} className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs transition-colors ${active ? "border-primary/45 bg-primary/5 text-on-surface font-medium" : done ? "border-success/35 bg-success-container/30 text-on-success-container" : "border-outline-variant/60 text-on-surface-variant/70"}`}>
              <span className={`w-2 h-2 rounded-full shrink-0 ${active ? "bg-primary animate-pulse" : done ? "bg-success" : "bg-outline-variant"}`} />
              <span>{label}</span>
            </div>
          );
        })}
      </div>
      <p className="font-mono text-[11px] text-on-surface-variant">Zero code execution · Nothing is stored in the database</p>
    </Card>
  );
}

function ExploreTabNav(props: {
  readonly activeTab: ExploreTab;
  readonly findingsCount: number;
  readonly secretCount: number;
  readonly diagramCount: number;
  readonly onSelectTab: (tab: ExploreTab) => void;
}) {
  const tabs: ReadonlyArray<{ readonly id: ExploreTab; readonly label: string; readonly icon: typeof BarChart3; readonly badge?: string; readonly danger?: boolean }> = [
    { id: "metrics", label: "Metrics", icon: BarChart3 },
    { id: "findings", label: "Findings", icon: AlertTriangle, badge: String(props.findingsCount) },
    { id: "secrets", label: "Secrets", icon: KeyRound, badge: String(props.secretCount), danger: props.secretCount > 0 },
    { id: "graph", label: "Dependency Graph", icon: Network },
    { id: "diagrams", label: "Diagrams", icon: Shapes, badge: String(props.diagramCount) },
  ];
  return (
    <nav aria-label="Public analysis views" className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-outline-variant">
      {tabs.map(({ id, label, icon: Icon, badge, danger }) => {
        const active = props.activeTab === id;
        return (
          <button key={id} type="button" onClick={() => props.onSelectTab(id)} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono text-xs font-semibold transition-all ${active ? "bg-primary text-on-primary shadow-btn-primary" : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"}`}>
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{label}</span>
            {badge ? (
              <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${active ? "bg-on-primary/15 text-on-primary" : danger ? "bg-error-container text-on-error-container" : "bg-surface-container text-on-surface-variant"}`}>
                {badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}

export function ResultHeaderCard(props: {
  readonly fullName: string;
  readonly htmlUrl: string;
  readonly branch: string;
  readonly commitSha: string;
  readonly commitMessage: string | null;
  readonly qualityBadge: QualityBadgeSummary;
  readonly activeTab: ExploreTab;
  readonly findingsCount: number;
  readonly secretCount: number;
  readonly diagramCount: number;
  readonly onSelectTab: (tab: ExploreTab) => void;
  readonly onRefresh: () => void;
}) {
  return (
    <Card className="p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <a href={props.htmlUrl} target="_blank" rel="noreferrer" className="font-mono text-base font-bold text-on-surface hover:text-primary inline-flex items-center gap-1.5">
              <span>{props.fullName}</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />
            </a>
            <QualityGradeBadge badge={props.qualityBadge} size="md" />
            <Badge tone="neutral">{props.branch} @ {props.commitSha.slice(0, 7)}</Badge>
          </div>
          {props.commitMessage ? <p className="text-xs text-on-surface-variant truncate max-w-3xl" title={props.commitMessage}>“{props.commitMessage}”</p> : null}
        </div>
        <Button size="sm" variant="outline" onClick={props.onRefresh}>
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />Re-run fresh
        </Button>
      </div>
      <ExploreTabNav activeTab={props.activeTab} findingsCount={props.findingsCount} secretCount={props.secretCount} diagramCount={props.diagramCount} onSelectTab={props.onSelectTab} />
    </Card>
  );
}
