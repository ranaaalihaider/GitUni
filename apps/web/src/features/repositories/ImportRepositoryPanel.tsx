"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { TextInput } from "@/components/ui/FormField";
import { Alert, Badge } from "@/components/ui/Primitives";

interface AccessibleRepo {
  readonly githubRepoId: number;
  readonly fullName: string;
  readonly htmlUrl: string;
  readonly isPrivate: boolean;
  readonly defaultBranch: string;
  readonly primaryLanguage: string | null;
}

export interface ImportRepositoryPanelProps {
  readonly initialUrl?: string;
}

function AccessibleRepoList(props: {
  readonly repos: readonly AccessibleRepo[];
  readonly importingUrl: string | null;
  readonly onSelect: (url: string) => void;
}) {
  if (props.repos.length === 0) {
    return <p className="text-body-sm font-mono text-on-surface-variant px-1">Click Load repos to browse your GitHub repositories.</p>;
  }
  return (
    <ul className="divide-y divide-outline-variant border border-outline-variant rounded-md max-h-64 overflow-y-auto bg-surface">
      {props.repos.map((r) => (
        <li key={r.githubRepoId} className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-surface-container transition-colors">
          <div className="min-w-0 flex items-center gap-2">
            <span className="font-mono text-mono-sm text-on-surface truncate">{r.fullName}</span>
            {r.primaryLanguage ? <Badge tone="neutral" mono>{r.primaryLanguage}</Badge> : null}
            {r.isPrivate ? <Badge tone="warning"><Lock className="w-3 h-3" aria-hidden="true" />Private</Badge> : null}
          </div>
          <Button size="sm" variant="primary" loading={props.importingUrl === r.htmlUrl} onClick={() => props.onSelect(r.htmlUrl)}>
            Analyze
          </Button>
        </li>
      ))}
    </ul>
  );
}

function TerminalAnalyzeBar(props: {
  readonly url: string;
  readonly showPicker: boolean;
  readonly importing: boolean;
  readonly onUrlChange: (v: string) => void;
  readonly onTogglePicker: () => void;
  readonly onSubmit: () => void;
}) {
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); props.onSubmit(); }}
      className="bg-surface-container-lowest border border-outline-variant rounded-md p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-card"
    >
      <div className="flex items-center gap-2 px-3 flex-1 min-w-0 font-mono text-xs">
        <span className="text-primary font-bold select-none">$</span>
        <span className="text-on-surface font-semibold whitespace-nowrap select-none">gituni analyze</span>
        <input
          type="url"
          aria-label="GitHub repository URL"
          value={props.url}
          onChange={(e) => props.onUrlChange(e.target.value)}
          placeholder="https://github.com/owner/nextjs-app"
          required
          className="flex-1 min-w-0 bg-transparent border-0 text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-0 font-mono text-xs py-1.5"
        />
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button type="button" onClick={props.onTogglePicker} className="h-9 px-3 rounded border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container transition-colors">
          {props.showPicker ? "Hide GitHub" : "Browse GitHub"}
        </button>
        <Button type="submit" variant="primary" size="sm" loading={props.importing} className="h-9 px-4">
          Validate &amp; Analyze
        </Button>
      </div>
    </form>
  );
}

export function ImportRepositoryPanel({ initialUrl = "" }: ImportRepositoryPanelProps) {
  const router = useRouter();
  const [showPicker, setShowPicker] = useState(false);
  const [url, setUrl] = useState(initialUrl);
  const [search, setSearch] = useState("");
  const [repos, setRepos] = useState<readonly AccessibleRepo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [importingUrl, setImportingUrl] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ readonly tone: "error" | "success"; readonly text: string } | null>(null);

  async function importByUrl(targetUrl: string) {
    if (!targetUrl.trim()) return;
    setFeedback(null); setImportingUrl(targetUrl);
    const res = await fetch("/api/repositories/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: targetUrl, startAnalysis: true }) });
    const body = (await res.json().catch(() => ({}))) as { message?: string; repository?: { full_name: string } };
    setImportingUrl(null);
    setFeedback(res.ok ? { tone: "success", text: `Validated ${body.repository?.full_name ?? "repository"} and queued analysis.` } : { tone: "error", text: body.message ?? "Repository validation failed." });
    if (res.ok) setUrl("");
    router.refresh();
  }

  async function loadAccessibleRepos() {
    setLoadingRepos(true); setFeedback(null);
    const res = await fetch(`/api/github/repos?q=${encodeURIComponent(search)}`);
    const body = (await res.json().catch(() => ({}))) as { repositories?: AccessibleRepo[]; message?: string };
    setLoadingRepos(false);
    if (!res.ok) { setFeedback({ tone: "error", text: body.message ?? "Could not fetch accessible repositories." }); return; }
    setRepos(body.repositories ?? []);
  }

  return (
    <div className="space-y-3">
      <TerminalAnalyzeBar
        url={url} showPicker={showPicker} importing={importingUrl !== null} onUrlChange={setUrl}
        onTogglePicker={() => { const next = !showPicker; setShowPicker(next); if (next && repos.length === 0) void loadAccessibleRepos(); }}
        onSubmit={() => { void importByUrl(url); }}
      />
      {feedback ? <Alert tone={feedback.tone}>{feedback.text}</Alert> : null}
      {showPicker ? (
        <div className="p-4 rounded-md border border-outline-variant bg-surface-container-lowest space-y-3 shadow-card">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <TextInput aria-label="Search GitHub repositories" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter accessible GitHub repositories..." className="pl-9 h-9" />
            </div>
            <Button variant="outline" size="sm" loading={loadingRepos} onClick={loadAccessibleRepos}><RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />Load repos</Button>
          </div>
          <AccessibleRepoList repos={repos} importingUrl={importingUrl} onSelect={importByUrl} />
        </div>
      ) : null}
    </div>
  );
}
