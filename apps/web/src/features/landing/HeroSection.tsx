"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Play, Sparkles, Terminal } from "lucide-react";
import type { HeroSlideMeta } from "./landingData";
import { HERO_SLIDES, SAMPLE_REPOS } from "./landingData";
import { HeroSlideVisual } from "./HeroShowcaseSlides";

export interface HeroSectionProps {
  readonly isAuthenticated: boolean;
}

const SLIDE_INTERVAL_MS = 5000;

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
            type="text"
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
    <div className="w-full shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-center px-0.5">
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
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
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
          <div className="px-4 py-2 border-b border-outline-variant bg-surface-container/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-error/70" />
              <span className="w-2.5 h-2.5 rounded-full bg-warning/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-success/80" />
              <span className="ml-2 font-mono text-[11px] text-on-surface font-semibold truncate">{props.slide.title}</span>
            </div>
            <span className="font-mono text-[10px] text-primary font-semibold shrink-0">LIVE PREVIEW</span>
          </div>
          <div className="p-3.5 space-y-2">
            <HeroSlideVisual key={props.isActive ? props.slideKey : props.slide.id} slideId={props.slide.id} />
            <p className="font-body text-xs text-on-surface-variant px-0.5">{props.slide.caption}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function HeroSection({ isAuthenticated }: HeroSectionProps) {
  const router = useRouter();
  const [repoUrl, setRepoUrl] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [inputFocused, setInputFocused] = useState(false);

  useEffect(() => {
    if (inputFocused) return;
    const timer = window.setInterval(() => setActiveIndex((prev) => (prev + 1) % HERO_SLIDES.length), SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [inputFocused]);

  function handleAnalyze(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = repoUrl.trim();
    if (!cleaned) {
      router.push("/explore");
      return;
    }
    router.push(isAuthenticated ? `/repositories?import=${encodeURIComponent(cleaned)}` : `/explore?repo=${encodeURIComponent(cleaned)}`);
  }

  return (
    <section className="pt-4 pb-8 md:pt-6 md:pb-10 px-4 sm:px-6 border-b border-outline-variant/80 bg-hero-mesh">
      <div className="max-w-[1320px] mx-auto flex flex-col gap-5">
        <div className="overflow-hidden">
          <div className="flex transition-transform duration-700 ease-out" style={{ transform: `translateX(-${activeIndex * 100}%)` }}>
            {HERO_SLIDES.map((slide, idx) => (
              <FullHeroSlidePanel key={slide.id} slide={slide} isActive={idx === activeIndex} slideKey={`${slide.id}-${activeIndex}`} />
            ))}
          </div>
        </div>
        <HeroUrlForm repoUrl={repoUrl} onChange={setRepoUrl} onSubmit={handleAnalyze} onFocusChange={setInputFocused} />
        <div className="flex items-center justify-center gap-2 pt-0.5" aria-label="Slide indicators">
          {HERO_SLIDES.map((slide, idx) => (
            <button
              key={slide.id}
              type="button"
              aria-label={`Show slide ${idx + 1}: ${slide.shortLabel}`}
              onClick={() => setActiveIndex(idx)}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                idx === activeIndex ? "w-8 bg-primary" : "w-2 bg-outline-variant hover:bg-primary/50"
              }`}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
