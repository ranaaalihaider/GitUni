export interface MetricCardItem {
  readonly title: string;
  readonly tag: string;
  readonly tagTone: "primary" | "secondary";
  readonly sampleValue: string;
  readonly description: string;
}

export interface HealthTierItem {
  readonly tier: "Bad" | "Average" | "Good";
  readonly range: string;
  readonly tone: "error" | "warning" | "success";
  readonly title: string;
  readonly summary: string;
  readonly indicators: readonly string[];
}

export interface HeroSlideMeta {
  readonly id: "extraction" | "diagrams" | "graph" | "scorecard";
  readonly shortLabel: string;
  readonly badge: string;
  readonly title: string;
  readonly headline: string;
  readonly description: string;
  readonly caption: string;
  readonly highlights: readonly string[];
}

export interface PipelineStepItem {
  readonly step: string;
  readonly title: string;
  readonly badge: string;
  readonly description: string;
}

export interface DiagramCategoryItem {
  readonly title: string;
  readonly count: string;
  readonly codes: readonly string[];
  readonly description: string;
}

export const SAMPLE_REPOS: readonly string[] = [
  "vercel/next.js",
  "supabase/supabase",
  "trpc/trpc",
];

export const HERO_SLIDES: readonly HeroSlideMeta[] = [
  {
    id: "extraction",
    shortLabel: "01 · AST Extraction",
    badge: "01 · AST Static Engine",
    title: "Code Extraction & Metric Analysis",
    headline: "Extract architecture & metrics without running code",
    description: "GitUni statically parses every Next.js and TypeScript file via the TypeScript Compiler AST to measure complexity, cohesion, fan-in/out, and strict type hygiene per commit.",
    caption: "TypeScript Compiler AST extracts complexity, cohesion, fan-in/out, and layer roles without executing code.",
    highlights: ["Zero code execution", "Commit-SHA cached", "Deterministic AST"],
  },
  {
    id: "diagrams",
    shortLabel: "02 · 17 Diagrams",
    badge: "02 · 17 Visual Blueprints",
    title: "17 Architecture Diagrams Generated",
    headline: "Generate 17 auto-fit diagrams in one click",
    description: "Explore Layered Architecture, Server/Client Boundaries, Class UML, Database ER, API Request Sequences, and Route Trees — auto-fitted and cached per commit.",
    caption: "Layered, Server/Client Boundary, Sequence, ER, Class UML, and Route trees cached per commit SHA.",
    highlights: ["Mermaid + Graph mode", "Auto-fit & center", "SVG / PNG / DOT export"],
  },
  {
    id: "graph",
    shortLabel: "03 · Dependency Graph",
    badge: "03 · Tarjan SCC Engine",
    title: "Typed Dependency Graph & Violations",
    headline: "Expose hidden cycles & layer violations live",
    description: "Inspect attributed module graphs that separate runtime and type-only imports, pinpoint Tarjan SCC circular cycles, and flag illegal cross-layer imports instantly.",
    caption: "Detects circular SCCs, God modules, Hub files, and illegal cross-layer imports in real time.",
    highlights: ["Tarjan SCC cycles", "Clean Architecture rules", "Hub & God detection"],
  },
  {
    id: "scorecard",
    shortLabel: "04 · Quality Scorecard",
    badge: "04 · 1–100 Scorecard + AI",
    title: "Weighted Scorecard & Executive Summary",
    headline: "Score every commit Good, Average, or Bad",
    description: "Weights 10 peer-reviewed metrics into an explainable 1–100 grade with a commit-cached 3-part AI executive summary highlighting your highest-impact refactors.",
    caption: "10 evidence-backed metrics scored 1–100 with a saved 3-part AI breakdown per commit.",
    highlights: ["10 weighted metrics", "Saved per commit SHA", "3-part AI summary"],
  },
];

export const PIPELINE_STEPS: readonly PipelineStepItem[] = [
  {
    step: "01",
    title: "Commit-Locked Clone",
    badge: "Immutable SHA",
    description: "Connect any public or OAuth GitHub repo. Results and diagrams are persisted per commit SHA for instant reloads.",
  },
  {
    step: "02",
    title: "AST & Complexity Scan",
    badge: "Zero Execution",
    description: "Parses every TypeScript/TSX file to compute Cyclomatic, Cognitive, Maintainability Index, duplication, and strictness.",
  },
  {
    step: "03",
    title: "Typed Graph & 17 Diagrams",
    badge: "Auto-Fit Engine",
    description: "Builds an attributed module graph with Tarjan SCC cycle detection and renders 17 focused Mermaid & graph views.",
  },
  {
    step: "04",
    title: "1–100 Scorecard & Wiki",
    badge: "Evidence-Backed",
    description: "Weights 10 peer-reviewed metrics into Good, Average, or Bad with an AI summary and interactive DeepWiki.",
  },
];

export const DIAGRAM_CATEGORIES: readonly DiagramCategoryItem[] = [
  {
    title: "Structure & Routing",
    count: "4 diagrams",
    codes: ["DG-01 System Context", "DG-02 Folder Tree", "DG-04 Route Structure", "DG-08 Component Tree"],
    description: "Next.js App/Pages route hierarchy, layouts, loading/error boundaries, and module directories.",
  },
  {
    title: "Dependencies & Coupling",
    count: "5 diagrams",
    codes: ["DG-03 Dependency Graph", "DG-06 Circular SCC", "DG-10 Module Cohesion", "DG-14 External Packages", "DG-17 Coupling & Instability"],
    description: "Runtime vs type-only edges, Tarjan cycle rings, afferent/efferent instability, and npm package hotspots.",
  },
  {
    title: "Architecture & Flows",
    count: "5 diagrams",
    codes: ["DG-09 Layered Architecture", "DG-11 Server/Client Boundary", "DG-12 API & Data Flow", "DG-13 API Request Sequence", "DG-15 React State & Hooks"],
    description: "Clean Architecture layer enforcement, RSC vs Client crossings, and end-to-end API sequence flows.",
  },
  {
    title: "Code & Data Models",
    count: "3 diagrams",
    codes: ["DG-05 Class & Interface UML", "DG-07 Database ER Model", "DG-16 TypeScript Contracts"],
    description: "True AST class/interface inheritance, Prisma/Drizzle/SQL ER crow's-foot relations, and shared types.",
  },
];

export const LANDING_METRICS_ROW_1: readonly MetricCardItem[] = [
  {
    title: "Layer Violations",
    tag: "16% weight",
    tagTone: "primary",
    sampleValue: "0.0%",
    description: "Percentage of dependency edges violating Clean Architecture direction rules.",
  },
  {
    title: "Cyclomatic Complexity",
    tag: "NIST ≤ 5.0",
    tagTone: "primary",
    sampleValue: "3.28 avg",
    description: "Linearly independent execution paths per function or method.",
  },
  {
    title: "Cognitive Complexity",
    tag: "Sonar ≤ 6.0",
    tagTone: "primary",
    sampleValue: "2.52 avg",
    description: "Weighted nesting depth and control-flow breaks affecting readability.",
  },
  {
    title: "Circular Dependencies",
    tag: "Tarjan SCC",
    tagTone: "secondary",
    sampleValue: "0 cycles",
    description: "Strongly connected runtime import cycles across modules and features.",
  },
];

export const LANDING_METRICS_ROW_2: readonly MetricCardItem[] = [
  {
    title: "Structural Modularity",
    tag: "Newman Q ≥ 0.35",
    tagTone: "primary",
    sampleValue: "Q = 0.44",
    description: "Community structure quality measuring clean separation between feature clusters.",
  },
  {
    title: "Maintainability Index",
    tag: "VS ≥ 65",
    tagTone: "secondary",
    sampleValue: "71.8 / 100",
    description: "Composite Halstead volume, cyclomatic complexity, and lines-of-code health.",
  },
  {
    title: "Technical Debt & Hygiene",
    tag: "SQALE A",
    tagTone: "secondary",
    sampleValue: "2.1% debt",
    description: "Duplication ratio, oversized God modules (>300 LOC), and TypeScript strictness.",
  },
];

export const HEALTH_TIERS: readonly HealthTierItem[] = [
  {
    tier: "Bad",
    range: "1 – 49 / 100",
    tone: "error",
    title: "Fragile & tightly coupled",
    summary: "Frequent layer violations, client-to-database imports, and runtime dependency cycles.",
    indicators: ["Circular runtime SCCs ≥ 15%", "Cross-layer violations", "God modules > 300 LOC"],
  },
  {
    tier: "Average",
    range: "50 – 74 / 100",
    tone: "warning",
    title: "Functional with hotspots",
    summary: "Clear routing and baseline separation, with isolated high-complexity or high-fan-out files.",
    indicators: ["Moderate cross-feature edges", "Isolated high CC functions", "Maintainability Index 40–64"],
  },
  {
    tier: "Good",
    range: "75 – 100 / 100",
    tone: "success",
    title: "Clean acyclic architecture",
    summary: "Strict unidirectional layers, low complexity, strong TypeScript hygiene, and zero cycles.",
    indicators: ["Zero runtime cycles", "Clean layer direction", "Strict TypeScript & Q ≥ 0.35"],
  },
];
