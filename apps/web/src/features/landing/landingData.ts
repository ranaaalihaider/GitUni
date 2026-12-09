export interface MetricCardItem {
  readonly title: string;
  readonly tag: string;
  readonly tagTone: "primary" | "secondary";
  readonly sampleValue: string;
  readonly description: string;
}

export interface HealthTierItem {
  readonly tier: "Weak" | "Average" | "Good";
  readonly tone: "error" | "warning" | "success";
  readonly title: string;
  readonly summary: string;
  readonly indicators: readonly string[];
}

export const SAMPLE_REPOS: readonly string[] = [
  "vercel/next.js",
  "supabase/supabase",
  "trpc/trpc",
];

export const LANDING_METRICS_ROW_1: readonly MetricCardItem[] = [
  {
    title: "LOC",
    tag: "lines",
    tagTone: "secondary",
    sampleValue: "48,920",
    description: "Source lines of code excluding generated artifacts and lockfiles.",
  },
  {
    title: "Cyclomatic Complexity",
    tag: "NIST ≤15",
    tagTone: "primary",
    sampleValue: "3.8 avg",
    description: "Linearly independent execution paths per function or method.",
  },
  {
    title: "Cognitive Complexity",
    tag: "Sonar ≤15",
    tagTone: "primary",
    sampleValue: "6.2 avg",
    description: "Weighted nesting depth and control-flow breaks affecting readability.",
  },
  {
    title: "Coupling",
    tag: "CBO",
    tagTone: "secondary",
    sampleValue: "0.24",
    description: "Inter-module dependency density across packages and app layers.",
  },
];

export const LANDING_METRICS_ROW_2: readonly MetricCardItem[] = [
  {
    title: "Cohesion",
    tag: "LCOM4",
    tagTone: "primary",
    sampleValue: "0.87",
    description: "Measures how tightly related exports and responsibilities are within each module.",
  },
  {
    title: "Fan-in",
    tag: "afferent",
    tagTone: "secondary",
    sampleValue: "14 max",
    description: "Count of internal modules importing a given file; highlights core shared utilities.",
  },
  {
    title: "Fan-out",
    tag: "efferent",
    tagTone: "secondary",
    sampleValue: "8 avg",
    description: "Number of outbound dependencies per file; flags orchestrators with excessive reach.",
  },
];

export const HEALTH_TIERS: readonly HealthTierItem[] = [
  {
    tier: "Weak",
    tone: "error",
    title: "Fragile & tightly coupled",
    summary: "Frequent layer violations, client-to-database imports, and runtime dependency cycles.",
    indicators: ["Circular runtime SCCs", "Client DB imports", "God modules > 300 LOC"],
  },
  {
    tier: "Average",
    tone: "warning",
    title: "Functional with hotspots",
    summary: "Clear routing and basic separation, with isolated high-complexity or high-fan-out files.",
    indicators: ["Moderate cross-feature edges", "Isolated high CC functions", "Mixed API handlers"],
  },
  {
    tier: "Good",
    tone: "success",
    title: "Clean acyclic architecture",
    summary: "Strict unidirectional layers, low complexity, strong TypeScript hygiene, and zero cycles.",
    indicators: ["Zero runtime cycles", "Clean layer direction", "Strict TypeScript"],
  },
];
