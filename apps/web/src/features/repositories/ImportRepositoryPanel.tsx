"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CloudUpload, Link2, Lock, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { TextInput } from "@/components/ui/FormField";
import { Alert, Badge, Card } from "@/components/ui/Primitives";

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
    return <p className="text-body-sm text-on-surface-variant">Click Load GitHub repositories to browse accessible repos.</p>;
  }
  return (
    <ul className="divide-y divide-outline-variant border border-outline-variant rounded max-h-72 overflow-y-auto bg-surface">
      {props.repos.map((r) => (
        <li key={r.githubRepoId} className="p-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-mono-md text-on-surface truncate">{r.fullName}</p>
            <div className="flex items-center gap-2 mt-0.5">
              {r.primaryLanguage ? <Badge tone="neutral" mono>{r.primaryLanguage}</Badge> : null}
              {r.isPrivate ? <Badge tone="warning"><Lock className="w-3 h-3" aria-hidden="true" />Private</Badge> : null}
            </div>
          </div>
          <Button size="sm" variant="primary" loading={props.importingUrl === r.htmlUrl} onClick={() => props.onSelect(r.htmlUrl)}>
            Import &amp; Analyze
          </Button>
        </li>
      ))}
    </ul>
  );
}

function ImportTabHeader(props: { readonly tab: "url" | "picker"; readonly onChange: (t: "url" | "picker") => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-start gap-3">
        <span className="w-11 h-11 rounded-md bg-tertiary-container text-on-tertiary-container flex items-center justify-center shrink-0">
          <CloudUpload className="w-5 h-5" aria-hidden="true" />
        </span>
        <div>
          <h2 className="font-title text-title-lg text-on-surface">Import Next.js + TypeScript repository</h2>
          <p className="text-body-sm text-on-surface-variant">Paste a public or authorized GitHub URL to run a full static architecture snapshot.</p>
        </div>
      </div>
      <div role="tablist" aria-label="Import method" className="inline-flex p-1 rounded-md bg-surface-container-low">
        <button type="button" role="tab" aria-selected={props.tab === "url"} onClick={() => props.onChange("url")} className={`px-3.5 py-1.5 rounded text-label-md font-label transition-colors ${props.tab === "url" ? "bg-primary text-on-primary shadow-sm" : "text-on-surface-variant hover:text-on-surface"}`}>
          Paste URL
        </button>
        <button type="button" role="tab" aria-selected={props.tab === "picker"} onClick={() => props.onChange("picker")} className={`px-3.5 py-1.5 rounded text-label-md font-label transition-colors ${props.tab === "picker" ? "bg-primary text-on-primary shadow-sm" : "text-on-surface-variant hover:text-on-surface"}`}>
          Browse GitHub
        </button>
      </div>
    </div>
  );
}

function UrlImportForm(props: {
  readonly url: string;
  readonly loading: boolean;
  readonly onChange: (val: string) => void;
  readonly onSubmit: () => void;
}) {
  return (
    <form onSubmit={(e) => { e.preventDefault(); props.onSubmit(); }} className="flex flex-col sm:flex-row gap-3">
      <div className="relative flex-1">
        <Link2 className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
        <TextInput mono aria-label="GitHub repository URL" value={props.url} onChange={(e) => props.onChange(e.target.value)} placeholder="https://github.com/owner/nextjs-app" className="pl-9" required />
      </div>
      <Button type="submit" variant="primary" loading={props.loading}>Validate &amp; Analyze</Button>
    </form>
  );
}

export function ImportRepositoryPanel({ initialUrl = "" }: ImportRepositoryPanelProps) {
  const router = useRouter();
  const [tab, setTab] = useState<"url" | "picker">("url");
  const [url, setUrl] = useState(initialUrl);
  const [search, setSearch] = useState("");
  const [repos, setRepos] = useState<readonly AccessibleRepo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [importingUrl, setImportingUrl] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ readonly tone: "error" | "success"; readonly text: string } | null>(null);

  async function importByUrl(targetUrl: string) {
    setFeedback(null);
    setImportingUrl(targetUrl);
    const res = await fetch("/api/repositories/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: targetUrl, startAnalysis: true }) });
    const body = (await res.json().catch(() => ({}))) as { message?: string; repository?: { full_name: string } };
    setImportingUrl(null);
    setFeedback(res.ok ? { tone: "success", text: `Validated ${body.repository?.full_name ?? "repository"} and queued analysis.` } : { tone: "error", text: body.message ?? "Repository validation failed." });
    if (res.ok) setUrl("");
    router.refresh();
  }

  async function loadAccessibleRepos() {
    setLoadingRepos(true);
    setFeedback(null);
    const res = await fetch(`/api/github/repos?q=${encodeURIComponent(search)}`);
    const body = (await res.json().catch(() => ({}))) as { repositories?: AccessibleRepo[]; message?: string };
    setLoadingRepos(false);
    if (!res.ok) { setFeedback({ tone: "error", text: body.message ?? "Could not fetch accessible repositories." }); return; }
    setRepos(body.repositories ?? []);
  }

  return (
    <Card className="p-6 space-y-4">
      <ImportTabHeader tab={tab} onChange={setTab} />
      {feedback ? <Alert tone={feedback.tone}>{feedback.text}</Alert> : null}
      {tab === "url" ? (
        <UrlImportForm url={url} loading={importingUrl !== null} onChange={setUrl} onSubmit={() => { void importByUrl(url); }} />
      ) : (
        <div className="space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <TextInput aria-label="Search GitHub repositories" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter by repository name..." className="pl-9" />
            </div>
            <Button variant="outline" loading={loadingRepos} onClick={loadAccessibleRepos}><RefreshCw className="w-4 h-4" aria-hidden="true" />Load repos</Button>
          </div>
          <AccessibleRepoList repos={repos} importingUrl={importingUrl} onSelect={importByUrl} />
        </div>
      )}
    </Card>
  );
}
