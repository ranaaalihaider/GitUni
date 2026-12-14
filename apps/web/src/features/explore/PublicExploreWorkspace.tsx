"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import type {
  CodeSymbolRecord,
  FileMetricRecord,
  FindingRecord,
  GraphCycleRecord,
  GraphEdgeRecord,
  GraphNodeRecord,
  GraphSnapshotRecord,
  GraphUnresolvedRecord,
  QualityBadgeSummary,
  RepoMetricsSummary,
} from "@gituni/contracts";
import type { DiagramAvailability } from "@/lib/diagrams/availability";
import { Alert, Card } from "@/components/ui/Primitives";
import { MetricsSummaryCards } from "@/features/analysis/MetricsSummaryCards";
import { MetricsWorkspace } from "@/features/analysis/MetricsWorkspace";
import { FindingsWorkspace } from "@/features/analysis/FindingsWorkspace";
import { SecretsWorkspace } from "@/features/analysis/SecretsWorkspace";
import { GraphExplorerWorkspace } from "@/features/graph/GraphExplorerWorkspace";
import { DiagramsWorkspace } from "@/features/diagrams/DiagramsWorkspace";
import { QualityGradeBadge } from "@/components/shared/QualityGradeBadge";
import {
  AnalyzingProgressCard,
  ExploreTopBar,
  PROGRESS_STAGES,
  ResultHeaderCard,
  type ExploreTab,
} from "./ExploreHeaderAndProgress";

interface PublicAnalysisPayload {
  readonly scoreToken?: string;
  readonly diagramToken?: string;
  readonly id: string;
  readonly analyzedAt: string;
  readonly fromCache?: boolean;
  readonly meta: {
    readonly owner: string;
    readonly name: string;
    readonly fullName: string;
    readonly description: string | null;
    readonly defaultBranch: string;
    readonly commitSha: string;
    readonly commitMessage: string | null;
    readonly htmlUrl: string;
    readonly primaryLanguage: string | null;
    readonly stars: number;
  };
  readonly analyzedFileCount: number;
  readonly skippedFileCount: number;
  readonly parseFailureCount: number;
  readonly tooSmall: boolean;
  readonly repoMetrics: RepoMetricsSummary;
  readonly files: readonly FileMetricRecord[];
  readonly symbols: readonly CodeSymbolRecord[];
  readonly findings: readonly FindingRecord[];
  readonly graphSnapshot: GraphSnapshotRecord;
  readonly nodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly unresolved: readonly GraphUnresolvedRecord[];
  readonly cycles: readonly GraphCycleRecord[];
  readonly availabilities: readonly DiagramAvailability[];
  readonly qualityBadge: QualityBadgeSummary;
}

function isSecret(f: FindingRecord): boolean {
  return f.category === "security_secret" || f.category === "security" || f.rule_id.startsWith("SEC-");
}

function MetricsTabBody({ data }: { readonly data: PublicAnalysisPayload }) {
  return (
    <div className="space-y-6">
      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-headline text-title-lg text-on-surface">Static Analysis &amp; Quality Rating</h2>
          <p className="text-body-sm text-on-surface-variant">
            Click the quality verdict badge to inspect the 10-parameter weighted benchmark table and AI executive summary.
          </p>
        </div>
        <QualityGradeBadge badge={data.qualityBadge} scoreToken={data.scoreToken} size="md" />
      </Card>
      <MetricsSummaryCards metrics={data.repoMetrics} analyzedFiles={data.analyzedFileCount} skippedFiles={data.skippedFileCount} parseFailures={data.parseFailureCount} />
      <MetricsWorkspace snapshotId={data.id} files={data.files} symbols={data.symbols} />
    </div>
  );
}

function ActiveTabWorkspace({ data, tab }: { readonly data: PublicAnalysisPayload; readonly tab: ExploreTab }) {
  if (tab === "metrics") return <MetricsTabBody data={data} />;
  if (tab === "findings") return <FindingsWorkspace snapshotId={data.id} findings={data.findings} initialCategory="all" />;
  if (tab === "secrets") return <SecretsWorkspace snapshotId={data.id} secrets={data.findings.filter(isSecret)} />;
  if (tab === "graph") {
    return (
      <GraphExplorerWorkspace
        analysisSnapshotId={data.id}
        graphSnapshot={data.graphSnapshot}
        nodes={data.nodes}
        edges={data.edges}
        unresolved={data.unresolved}
        cycles={data.cycles}
      />
    );
  }
  return <DiagramsWorkspace diagramToken={data.diagramToken} analysisSnapshotId={data.id} availabilities={data.availabilities} graphNodes={data.nodes} graphEdges={data.edges} />;
}

function usePublicExploreController(initialRepoUrl: string) {
  const router = useRouter();
  const [repoUrl, setRepoUrl] = useState(initialRepoUrl);
  const [loading, setLoading] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<PublicAnalysisPayload | null>(null);
  const [activeTab, setActiveTab] = useState<ExploreTab>("metrics");
  const lastAutoRunRef = useRef<string>("");

  const runAnalysis = useCallback(async (urlToRun: string, forceRefresh = false) => {
    const cleaned = urlToRun.trim();
    if (!cleaned) { setError("Enter a public GitHub repository URL to analyze."); return; }
    setLoading(true);
    setError(null);
    setStageIndex(0);
    const timer = window.setInterval(() => setStageIndex((prev) => Math.min(PROGRESS_STAGES.length - 1, prev + 1)), 2200);
    try {
      const res = await fetch("/api/public/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ repoUrl: cleaned, forceRefresh }) });
      const body = (await res.json().catch(() => ({}))) as PublicAnalysisPayload & { readonly message?: string };
      if (!res.ok) { setError(body.message ?? "Could not analyze this public repository."); setData(null); return; }
      setData(body);
      setActiveTab("metrics");
      router.replace(`/explore?repo=${encodeURIComponent(cleaned)}`, { scroll: false });
    } catch {
      setError("Network error while running public repository analysis.");
    } finally {
      window.clearInterval(timer);
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const trimmed = initialRepoUrl.trim();
    if (trimmed && lastAutoRunRef.current !== trimmed) {
      lastAutoRunRef.current = trimmed;
      void runAnalysis(trimmed, false);
    }
  }, [initialRepoUrl, runAnalysis]);

  return { repoUrl, setRepoUrl, loading, stageIndex, error, data, activeTab, setActiveTab, runAnalysis };
}

export function PublicExploreWorkspace({ initialRepoUrl }: { readonly initialRepoUrl: string }) {
  const c = usePublicExploreController(initialRepoUrl);
  const secretCount = c.data ? c.data.findings.filter(isSecret).length : 0;

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-7 py-6 space-y-5">
      <ExploreTopBar repoUrl={c.repoUrl} loading={c.loading} onUrlChange={c.setRepoUrl} onSubmit={(e) => { e.preventDefault(); void c.runAnalysis(c.repoUrl, false); }} />
      {c.error ? <Alert tone="error">{c.error}</Alert> : null}
      {c.loading ? <AnalyzingProgressCard repoUrl={c.repoUrl} stageIndex={c.stageIndex} /> : null}
      {!c.loading && !c.data && !c.error ? (
        <Card className="p-10 max-w-2xl mx-auto text-center space-y-3">
          <Sparkles className="w-7 h-7 text-primary mx-auto" aria-hidden="true" />
          <h1 className="font-headline text-headline-md text-on-surface">Instant Public Repository Analysis</h1>
          <p className="text-body-sm text-on-surface-variant">
            Paste any public GitHub Next.js / TypeScript repository link above to inspect its Quality Scorecard, 5-layer secret scan, dependency graph, and all 18 architecture diagrams — no account required.
          </p>
        </Card>
      ) : null}
      {!c.loading && c.data ? (
        <div className="space-y-5">
          <ResultHeaderCard
            fullName={c.data.meta.fullName}
            htmlUrl={c.data.meta.htmlUrl}
            branch={c.data.meta.defaultBranch}
            commitSha={c.data.meta.commitSha}
            commitMessage={c.data.meta.commitMessage}
            qualityBadge={c.data.qualityBadge}
            scoreToken={c.data.scoreToken}
            activeTab={c.activeTab}
            findingsCount={c.data.findings.length}
            secretCount={secretCount}
            diagramCount={c.data.availabilities.length + 1}
            onSelectTab={c.setActiveTab}
            onRefresh={() => void c.runAnalysis(c.repoUrl || c.data!.meta.htmlUrl, true)}
          />
          <ActiveTabWorkspace data={c.data} tab={c.activeTab} />
        </div>
      ) : null}
    </div>
  );
}
