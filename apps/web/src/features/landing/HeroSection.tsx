"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Pause, Play, Sparkles, Terminal } from "lucide-react";
import { HERO_SLIDES, SAMPLE_REPOS } from "./landingData";
import { HeroSlideVisual } from "./HeroShowcaseSlides";

export interface HeroSectionProps {
  readonly isAuthenticated: boolean;
}

const SLIDE_INTERVAL_MS = 5500;

function HeroUrlForm(props: {
  readonly repoUrl: string;
  readonly onChange: (val: string) => void;
  readonly onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div className="space-y-3 pt-1">
      <form onSubmit={props.onSubmit} className="flex flex-col sm:flex-row gap-2.5 p-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant shadow-card">
        <div className="relative flex-1 flex items-center">
          <span className="pl-3 pr-2 font-mono text-xs font-bold text-primary select-none shrink-0">$ gituni analyze</span>
          <input
            type="url"
            aria-label="GitHub repository URL"
            value={props.repoUrl}
            onChange={(e) => props.onChange(e.target.value)}
            placeholder="https://github.com/owner/repository"
            className="w-full h-10 pr-3 bg-transparent font-mono text-xs sm:text-mono-md text-on-surface focus:outline-none"
          />
        </div>
        <button type="submit" className="h-10 inline-flex items-center justify-center gap-2 px-5 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-btn-primary hover:opacity-95 shrink-0 transition-opacity">
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          Analyze Repo
        </button>
      </form>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[11px] text-on-surface-variant">Try:</span>
        {SAMPLE_REPOS.map((repo) => (
          <button
            key={repo}
            type="button"
            onClick={() => props.onChange(`https://github.com/${repo}`)}
            className="font-mono text-[11px] text-on-surface-variant px-2.5 py-0.5 rounded-full bg-surface-container-lowest border border-outline-variant hover:border-primary hover:text-primary transition-colors"
          >
            {repo}
          </button>
        ))}
      </div>
    </div>
  );
}

function HeroSliderToolbar(props: {
  readonly title: string;
  readonly paused: boolean;
  readonly onTogglePause: () => void;
  readonly onPrev: () => void;
  readonly onNext: () => void;
}) {
  return (
    <div className="px-4 py-2.5 border-b border-outline-variant bg-surface-container/60 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <span className="w-2.5 h-2.5 rounded-full bg-error/70" />
        <span className="w-2.5 h-2.5 rounded-full bg-warning/80" />
        <span className="w-2.5 h-2.5 rounded-full bg-success/80" />
        <span className="ml-2 font-mono text-[11px] text-on-surface font-semibold truncate">{props.title}</span>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button type="button" onClick={props.onTogglePause} aria-label={props.paused ? "Resume slider" : "Pause slider"} className="p-1 rounded hover:bg-surface-container text-on-surface-variant hover:text-on-surface">
          {props.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
        </button>
        <button type="button" onClick={props.onPrev} aria-label="Previous slide" className="p-1 rounded hover:bg-surface-container text-on-surface-variant hover:text-on-surface">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button type="button" onClick={props.onNext} aria-label="Next slide" className="p-1 rounded hover:bg-surface-container text-on-surface-variant hover:text-on-surface">
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function HeroSliderTabs(props: {
  readonly activeIndex: number;
  readonly onSelect: (index: number) => void;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-outline-variant bg-surface-container/40">
      {HERO_SLIDES.map((slide, idx) => {
        const isActive = idx === props.activeIndex;
        return (
          <button
            key={slide.id}
            type="button"
            onClick={() => props.onSelect(idx)}
            className={`px-3 py-2.5 text-left font-mono text-[11px] border-r last:border-r-0 border-outline-variant/60 transition-colors ${
              isActive
                ? "bg-surface-container-lowest text-primary font-bold border-t-2 border-t-primary"
                : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container/80"
            }`}
          >
            <div className="truncate">{slide.shortLabel}</div>
          </button>
        );
      })}
    </div>
  );
}

function HeroSliderStage() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [paused]);

  const current = HERO_SLIDES[activeIndex] ?? HERO_SLIDES[0];
  if (!current) return null;

  return (
    <div
      className="rounded-xl border border-outline-variant bg-surface-container-lowest shadow-elevated overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <HeroSliderToolbar
        title={current.title}
        paused={paused}
        onTogglePause={() => setPaused((p) => !p)}
        onPrev={() => setActiveIndex((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
        onNext={() => setActiveIndex((prev) => (prev + 1) % HERO_SLIDES.length)}
      />
      <div className="p-4 space-y-3">
        <HeroSlideVisual key={current.id} slideId={current.id} />
        <p className="font-body text-xs text-on-surface-variant px-0.5">{current.caption}</p>
      </div>
      <HeroSliderTabs activeIndex={activeIndex} onSelect={setActiveIndex} />
    </div>
  );
}

export function HeroSection({ isAuthenticated }: HeroSectionProps) {
  const router = useRouter();
  const [repoUrl, setRepoUrl] = useState("https://github.com/vercel/next.js");

  function handleAnalyze(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = isAuthenticated
      ? `/repositories?import=${encodeURIComponent(repoUrl.trim())}`
      : `/login?next=${encodeURIComponent("/repositories")}`;
    router.push(target);
  }

  return (
    <section className="py-12 md:py-16 px-4 sm:px-6 border-b border-outline-variant/80 bg-hero-mesh">
      <div className="max-w-[1320px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 flex flex-col gap-5">
          <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-surface-container-lowest text-primary border border-primary/30 shadow-sm">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="font-mono text-[11px] font-semibold">AST Static Engine · 17 Diagrams · 1–100 Scorecard</span>
          </div>
          <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-surface leading-[1.08] tracking-tight">
            Understand your codebase architecture in seconds
          </h1>
          <p className="font-body text-body-lg text-on-surface-variant max-w-xl">
            GitUni statically parses Next.js &amp; TypeScript repositories into typed dependency graphs,
            17 auto-fit architecture diagrams, DeepWiki docs, and an evidence-backed 1–100 Quality Scorecard.
          </p>
          <HeroUrlForm repoUrl={repoUrl} onChange={setRepoUrl} onSubmit={handleAnalyze} />
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 font-mono text-xs text-on-surface-variant">
            <span className="inline-flex items-center gap-1.5"><Terminal className="w-3.5 h-3.5 text-primary" />Zero code execution</span>
            <span>·</span>
            <span>Commit-SHA cached</span>
            <span>·</span>
            <span>Groq AI executive summary</span>
          </div>
        </div>
        <div className="lg:col-span-6">
          <HeroSliderStage />
        </div>
      </div>
    </section>
  );
}
