import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";

export interface ThresholdsConfig {
  readonly version: string;
  readonly rawYaml: string;
  readonly configHash: string;
  readonly discovery: {
    readonly too_small_min_files: number;
  };
  readonly thresholds: {
    readonly cyclomatic_complexity: { readonly info: number; readonly low: number; readonly medium: number; readonly high: number };
    readonly cognitive_complexity: { readonly medium: number; readonly high: number };
    readonly file_loc: { readonly medium: number; readonly high: number };
    readonly function_loc: { readonly info: number; readonly medium: number; readonly high: number };
    readonly nesting_depth: { readonly medium: number; readonly high: number };
    readonly params_per_function: { readonly info: number; readonly low: number; readonly medium: number };
    readonly statements_per_function: { readonly info: number; readonly low: number };
    readonly nested_callbacks: { readonly medium: number };
    readonly branch_points_per_unit: { readonly info: number };
    readonly duplication_percent: { readonly repo_medium: number; readonly file_low: number; readonly file_medium: number };
    readonly maintainability_index: { readonly green_min: number; readonly yellow_min: number };
    readonly wmc_per_class: { readonly info: number; readonly medium: number };
    readonly fan_out: { readonly low: number; readonly medium: number };
    readonly cycle_size: { readonly medium: number; readonly high: number };
    readonly ts_explicit_any: { readonly low: number; readonly medium: number };
    readonly ts_non_null: { readonly info: number; readonly low: number };
    readonly technical_debt_ratio_percent: { readonly A_max: number; readonly B_max: number; readonly C_max: number; readonly D_max: number };
  };
}

function locateThresholdsPath(): string {
  const candidates = [
    path.resolve(process.cwd(), "packages/config/thresholds.yaml"),
    path.resolve(process.cwd(), "../../packages/config/thresholds.yaml"),
    path.resolve(process.cwd(), "../packages/config/thresholds.yaml"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(/* turbopackIgnore: true */ c)) return c;
  }
  throw new Error("Unable to locate packages/config/thresholds.yaml");
}

let cachedConfig: ThresholdsConfig | null = null;

export function loadThresholdsConfig(): ThresholdsConfig {
  if (cachedConfig) return cachedConfig;
  const filePath = locateThresholdsPath();
  const rawYaml = fs.readFileSync(/* turbopackIgnore: true */ filePath, "utf8");
  const parsed = yaml.load(rawYaml) as Omit<ThresholdsConfig, "rawYaml" | "configHash">;
  const configHash = crypto.createHash("sha256").update(rawYaml).digest("hex");
  cachedConfig = { ...parsed, rawYaml, configHash };
  return cachedConfig;
}
