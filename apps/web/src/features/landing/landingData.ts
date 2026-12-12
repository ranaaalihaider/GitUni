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
}

export interface JudgingRuleReference {
  readonly metric: string;
  readonly category: string;
  readonly healthyRange: string;
  readonly poorThreshold: string;
  readonly weight: string;
  readonly reference: string;
}

export const SAMPLE_REPOS: readonly string[] = [
  "Aimen-Shahzad/typescript-nextjs-starter",
  "vercel/commerce",
  "shadcn-ui/taxonomy",
];

export const HERO_SLIDES: readonly HeroSlideMeta[] = [
  {
    id: "extraction",
    shortLabel: "AST Extraction",
    badge: "01 · AST Static Engine",
    title: "Code Extraction & Metric Analysis",
    headline: "Extract architecture & metrics without running code",
    description: "GitUni statically parses every Next.js and TypeScript file via the TypeScript Compiler AST to measure complexity, cohesion, fan-in/out, and strict type hygiene per commit.",
    caption: "TypeScript Compiler AST extracts complexity, cohesion, fan-in/out, and layer roles without executing code.",
    highlights: ["Zero code execution", "Commit-SHA cached", "Deterministic AST"],
  },
  {
    id: "diagrams",
    shortLabel: "17 Diagrams",
    badge: "02 · 17 Visual Blueprints",
    title: "17 Architecture Diagrams Generated",
    headline: "Generate 17 auto-fit diagrams in one click",
    description: "Explore Layered Architecture, Server/Client Boundaries, Class UML, Database ER, API Request Sequences, and Route Trees — auto-fitted and cached per commit.",
    caption: "Layered, Server/Client Boundary, Sequence, ER, Class UML, and Route trees cached per commit SHA.",
    highlights: ["Mermaid + Graph mode", "Auto-fit & center", "SVG / PNG / DOT export"],
  },
  {
    id: "graph",
    shortLabel: "Dependency Graph",
    badge: "03 · Tarjan SCC Engine",
    title: "Typed Dependency Graph & Violations",
    headline: "Expose hidden cycles & layer violations live",
    description: "Inspect attributed module graphs that separate runtime and type-only imports, pinpoint Tarjan SCC circular cycles, and flag illegal cross-layer imports instantly.",
    caption: "Detects circular SCCs, God modules, Hub files, and illegal cross-layer imports in real time.",
    highlights: ["Tarjan SCC cycles", "Clean Architecture rules", "Hub & God detection"],
  },
  {
    id: "scorecard",
    shortLabel: "Quality Scorecard",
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
    description: "Clones the exact commit SHA and persists all artifacts in PostgreSQL for 0 ms repeat loads.",
  },
  {
    step: "02",
    title: "AST & Metric Extraction",
    badge: "Zero Execution",
    description: "Parses TypeScript/TSX ASTs to compute LOC, CC, Cognitive, MI, duplication, and strictness.",
  },
  {
    step: "03",
    title: "Graph & 17 Diagrams",
    badge: "Tarjan SCC",
    description: "Builds runtime/type-only dependency edges, flags violations, and generates 17 auto-fit diagrams.",
  },
  {
    step: "04",
    title: "Scorecard & DeepWiki",
    badge: "1–100 + AI",
    description: "Evaluates 10 weighted rules into Good/Average/Bad with an executive AI summary and Wiki.",
  },
];

export const DIAGRAM_CATEGORIES: readonly DiagramCategoryItem[] = [
  {
    title: "Structure & Routing",
    count: "4",
    codes: ["DG-01 System Context", "DG-02 Folder Tree", "DG-04 Route Structure", "DG-08 Component Tree"],
  },
  {
    title: "Dependencies & Coupling",
    count: "5",
    codes: ["DG-03 Dependency Graph", "DG-06 Circular SCC", "DG-10 Cohesion", "DG-14 External Packages", "DG-17 Instability"],
  },
  {
    title: "Architecture & Flows",
    count: "5",
    codes: ["DG-09 Layered", "DG-11 RSC/Client Boundary", "DG-12 API Data Flow", "DG-13 API Sequence", "DG-15 React Hooks"],
  },
  {
    title: "Code & Data Models",
    count: "3",
    codes: ["DG-05 Class & Interface UML", "DG-07 Database ER", "DG-16 TypeScript Contracts"],
  },
];

export const JUDGING_RULE_REFERENCES: readonly JudgingRuleReference[] = [
  {
    metric: "Architectural Layer Violations",
    category: "Architecture",
    healthyRange: "0% violating edges",
    poorThreshold: "≥ 15% violating edges",
    weight: "16%",
    reference: "Robert C. Martin — Clean Architecture (2017)",
  },
  {
    metric: "Circular Dependency Ratio",
    category: "Coupling",
    healthyRange: "0% files in cycles",
    poorThreshold: "≥ 15% files in cycles",
    weight: "14%",
    reference: "Robert C. Martin — Acyclic Dependencies Principle / Tarjan (1972) SCC",
  },
  {
    metric: "Cyclomatic Complexity (Avg CC)",
    category: "Complexity",
    healthyRange: "≤ 5.0 avg (unit ≤ 10)",
    poorThreshold: "≥ 15.0 avg CC",
    weight: "13%",
    reference: "Thomas J. McCabe (1976) / NIST SP 500-235",
  },
  {
    metric: "Cognitive Complexity (Avg)",
    category: "Complexity",
    healthyRange: "≤ 6.0 avg (unit ≤ 15)",
    poorThreshold: "≥ 18.0 avg",
    weight: "12%",
    reference: "G. Ann Campbell — SonarSource Rule S3776 (2018)",
  },
  {
    metric: "Maintainability Index (Avg MI)",
    category: "Maintainability",
    healthyRange: "≥ 65 / 100",
    poorThreshold: "≤ 20 / 100",
    weight: "11%",
    reference: "Oman & Hagemeister (1992) / Microsoft VS Code Metrics",
  },
  {
    metric: "Structural Modularity (Q)",
    category: "Modularity",
    healthyRange: "Q ≥ 0.35 (0.30–0.70)",
    poorThreshold: "Q ≤ 0.05",
    weight: "10%",
    reference: "Newman & Girvan (2004) — Network Modularity Q",
  },
  {
    metric: "Technical Debt Ratio",
    category: "Maintainability",
    healthyRange: "≤ 5.0% (Grade A)",
    poorThreshold: "≥ 25.0% (Grade D/E)",
    weight: "8%",
    reference: "Jean-Louis Letouzey (2012) — SQALE Method / SonarQube",
  },
  {
    metric: "Code Duplication Ratio",
    category: "Duplication",
    healthyRange: "≤ 3.0% duplicated lines",
    poorThreshold: "≥ 15.0% duplicated lines",
    weight: "7%",
    reference: "SonarQube 'Sonar way' Quality Gate Standard",
  },
  {
    metric: "File Size & God-Module Hygiene",
    category: "Modularity",
    healthyRange: "≤ 5% files > 300 LOC, 0 God",
    poorThreshold: "≥ 30% oversized files",
    weight: "5%",
    reference: "Software Improvement Group — Building Maintainable Software (O'Reilly, 2016)",
  },
  {
    metric: "TypeScript Safety Hygiene",
    category: "Type Safety",
    healthyRange: "strict: true & ≤ 2 any/KLOC",
    poorThreshold: "strict: false & ≥ 25 any/KLOC",
    weight: "4%",
    reference: "TypeScript Strict Compiler Spec & @typescript-eslint",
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
