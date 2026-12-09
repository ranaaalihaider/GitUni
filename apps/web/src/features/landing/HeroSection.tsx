"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Link2, Play, Terminal } from "lucide-react";
import { SAMPLE_REPOS } from "./landingData";
import { GraphPreviewCard } from "./GraphPreviewCard";

export interface HeroSectionProps {
  readonly isAuthenticated: boolean;
}

function HeroUrlForm(props: {
  readonly repoUrl: string;
  readonly onChange: (val: string) => void;
  readonly onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div className="space-y-3 pt-1">
      <form onSubmit={props.onSubmit} className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Link2 className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <input
            type="url"
            aria-label="GitHub repository URL"
            value={props.repoUrl}
            onChange={(e) => props.onChange(e.target.value)}
            placeholder="https://github.com/owner/repository"
            className="w-full h-11 pl-9 pr-3 rounded bg-surface border border-outline-variant font-mono text-mono-md text-on-surface focus:border-secondary focus:ring-1 focus:ring-secondary focus:outline-none"
          />
        </div>
        <button type="submit" className="h-11 inline-flex items-center justify-center gap-2 px-6 rounded bg-primary text-on-primary font-label text-label-lg hover:opacity-95 shrink-0">
          <Play className="w-4 h-4" aria-hidden="true" />
          Analyze
        </button>
      </form>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-body text-body-sm text-on-surface-variant">Examples:</span>
        {SAMPLE_REPOS.map((repo) => (
          <button key={repo} type="button" onClick={() => props.onChange(`https://github.com/${repo}`)} className="font-mono text-mono-sm text-secondary px-2 py-0.5 rounded bg-surface border border-outline-variant hover:bg-secondary-container">
            {repo}
          </button>
        ))}
      </div>
    </div>
  );
}

export function HeroSection({ isAuthenticated }: HeroSectionProps) {
  const router = useRouter();
  const [repoUrl, setRepoUrl] = useState("https://github.com/calcom/cal.com");

  function handleAnalyze(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = isAuthenticated
      ? `/repositories?import=${encodeURIComponent(repoUrl.trim())}`
      : `/login?next=${encodeURIComponent("/repositories")}`;
    router.push(target);
  }

  return (
    <section className="py-14 md:py-20 px-4 sm:px-6 border-b border-outline-variant/80 bg-hero-mesh">
      <div className="max-w-[1320px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 flex flex-col gap-5">
          <div className="inline-flex items-center gap-2 self-start px-3.5 py-1.5 rounded-full bg-secondary-container/90 text-on-secondary-container border border-secondary/20 shadow-sm">
            <Terminal className="w-4 h-4" aria-hidden="true" />
            <span className="font-mono text-mono-sm">AST + Typed Graph Static Engine</span>
          </div>
          <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-surface">
            Understand your codebase architecture in seconds
          </h1>
          <p className="font-body text-body-lg text-on-surface-variant max-w-xl">
            Connect GitHub and analyze Next.js + TypeScript repositories to inspect typed
            dependency graphs, quantify structural metrics, and generate 12 architecture diagrams.
          </p>
          <HeroUrlForm repoUrl={repoUrl} onChange={setRepoUrl} onSubmit={handleAnalyze} />
        </div>
        <div className="lg:col-span-6">
          <div className="rounded-2xl shadow-elevated transition-transform duration-300 hover:-translate-y-1">
            <GraphPreviewCard />
          </div>
        </div>
      </div>
    </section>
  );
}
