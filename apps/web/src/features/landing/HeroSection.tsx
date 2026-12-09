"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Pause, Play, Sparkles, Terminal } from "lucide-react";
import type { HeroSlideMeta } from "./landingData";
import { HERO_SLIDES, SAMPLE_REPOS } from "./landingData";
import { HeroSlideVisual } from "./HeroShowcaseSlides";

export interface HeroSectionProps {
  readonly isAuthenticated: boolean;
}

const SLIDE_INTERVAL_MS = 5200;

function HeroUrlForm(props: {
  readonly repoUrl: string;
  readonly onChange: (val: string) => void;
  readonly onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  readonly onFocusChange: (focused: boolean) => void;
}) {
  return (
    <div className="space-y-2.5">
      <form onSubmit={props.onSubmit} className="flex flex-col sm:flex-row gap-2.5 p-1.5 rounded-xl bg-surface-container-lowest border border-outline-variant shadow-card">
        <div className="relative flex-1 flex items-center min-w-0">
          <span className="pl-3 pr-2 font-mono text-xs font-bold text-primary select-none shrink-0">$ gituni analyze</span>
          <input
            type="url"
            aria-label="GitHub repository URL"
            value={props.repoUrl}
            onFocus={() => props.onFocusChange(true)}
            onBlur={() => props.onFocusChange(false)}
            onChange={(e) => props.onChange(e.target.value)}
            placeholder="https://github.com/owner/repository"
            className="w-full h-10 pr-3 bg-transparent font-mono text-xs sm:text-mono-md text-on-surface focus:outline-none"
          />
        </div>
        <button type="submit" className="h-10 inline-flex items-center justify-center gap-2 px-5 rounded-lg bg-primary text-on-primary font-label text-label-lg shadow-btn-primary hover:opacity-95 shrink-0 transition-opacity">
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

function FullHeroSlidePanel(props: {
  readonly slide: HeroSlideMeta;
  readonly isActive: boolean;
  readonly slideKey: string;
}) {
  return (
    <div className="w-full shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center px-1 py-2">
      <div className="lg:col-span-6 flex flex-col gap-4">
        <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-surface-container-lowest text-primary border border-primary/30 shadow-sm">
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="font-mono text-[11px] font-semibold">{props.slide.badge}</span>
        </div>
        <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-surface leading-[1.08] tracking-tight">
          {props.slide.headline}
        </h1>
        <p className="font-body text-body-lg text-on-surface-variant max-w-xl">
          {props.slide.description}
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {props.slide.highlights.map((chip) => (
            <span key={chip} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface">
              <Terminal className="w-3 h-3 text-primary" aria-hidden="true" />
              {chip}
            </span>
          ))}
        </div>
      </div>

      <div className="lg:col-span-6">
        <div className="rounded-xl border border-outline-variant bg-surface-container-lowest shadow-elevated overflow-hidden">
          <div className="px-4 py-2.5 border-b border-outline-variant bg-surface-container/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-error/70" />
              <span className="w-2.5 h-2.5 rounded-full bg-warning/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-success/80" />
              <span className="ml-2 font-mono text-[11px] text-on-surface font-semibold truncate">{props.slide.title}</span>
            </div>
            <span className="font-mono text-[10px] text-primary font-semibold shrink-0">LIVE PREVIEW</span>
          </div>
          <div className="p-4 space-y-2.5">
            <HeroSlideVisual key={props.isActive ? props.slideKey : props.slide.id} slideId={props.slide.id} />
            <p className="font-body text-xs text-on-surface-variant px-0.5">{props.slide.caption}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function HeroCarouselBar(props: {
  readonly activeIndex: number;
  readonly paused: boolean;
  readonly onSelect: (index: number) => void;
  readonly onTogglePause: () => void;
  readonly onPrev: () => void;
  readonly onNext: () => void;
}) {
  return (
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
      <div className="flex-1 grid grid-cols-2 lg:grid-cols-4 gap-2">
        {HERO_SLIDES.map((slide, idx) => {
          const isActive = idx === props.activeIndex;
          return (
            <button
              key={slide.id}
              type="button"
              onClick={() => props.onSelect(idx)}
              className={`relative overflow-hidden rounded-lg px-3 py-2.5 text-left border transition-colors ${
                isActive ? "bg-surface-container-lowest border-primary text-on-surface shadow-sm" : "bg-surface-container-lowest/60 border-outline-variant text-on-surface-variant hover:text-on-surface hover:border-primary/40"
              }`}
            >
              <div className={`font-mono text-[11px] truncate ${isActive ? "text-primary font-bold" : "font-medium"}`}>{slide.shortLabel}</div>
              <div className="mt-1.5 h-1 w-full rounded-full bg-surface-container overflow-hidden">
                {isActive && !props.paused ? <div key={`prog-${props.activeIndex}`} className="h-full rounded-full bg-primary animate-slide-progress" /> : <div className={`h-full rounded-full ${isActive ? "bg-primary w-full" : "w-0"}`} />}
              </div>
            </button>
          );
        })}
      </div>
      <div className="flex items-center justify-end gap-1.5 shrink-0">
        <button type="button" onClick={props.onTogglePause} aria-label={props.paused ? "Resume auto-scroll" : "Pause auto-scroll"} className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-primary hover:border-primary/50 transition-colors">
          {props.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
        </button>
        <button type="button" onClick={props.onPrev} aria-label="Previous hero slide" className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-primary hover:border-primary/50 transition-colors">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button type="button" onClick={props.onNext} aria-label="Next hero slide" className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-primary hover:border-primary/50 transition-colors">
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export function HeroSection({ isAuthenticated }: HeroSectionProps) {
  const router = useRouter();
  const [repoUrl, setRepoUrl] = useState("https://github.com/vercel/next.js");
  const [activeIndex, setActiveIndex] = useState(0);
  const [manualPause, setManualPause] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const isPaused = manualPause || inputFocused;

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => setActiveIndex((prev) => (prev + 1) % HERO_SLIDES.length), SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  function handleAnalyze(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push(isAuthenticated ? `/repositories?import=${encodeURIComponent(repoUrl.trim())}` : `/login?next=${encodeURIComponent("/repositories")}`);
  }

  return (
    <section className="py-10 md:py-14 px-4 sm:px-6 border-b border-outline-variant/80 bg-hero-mesh">
      <div className="max-w-[1320px] mx-auto flex flex-col gap-6">
        <div className="overflow-hidden">
          <div className="flex transition-transform duration-700 ease-out" style={{ transform: `translateX(-${activeIndex * 100}%)` }}>
            {HERO_SLIDES.map((slide, idx) => (
              <FullHeroSlidePanel key={slide.id} slide={slide} isActive={idx === activeIndex} slideKey={`${slide.id}-${activeIndex}`} />
            ))}
          </div>
        </div>
        <HeroUrlForm repoUrl={repoUrl} onChange={setRepoUrl} onSubmit={handleAnalyze} onFocusChange={setInputFocused} />
        <HeroCarouselBar
          activeIndex={activeIndex}
          paused={isPaused}
          onSelect={setActiveIndex}
          onTogglePause={() => setManualPause((p) => !p)}
          onPrev={() => setActiveIndex((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
          onNext={() => setActiveIndex((prev) => (prev + 1) % HERO_SLIDES.length)}
        />
      </div>
    </section>
  );
}
