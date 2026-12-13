import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import type { FindingSeverity, GraphLayer } from "@gituni/contracts";

export interface LayersYamlConfig {
  readonly version: string;
  readonly confidence: {
    readonly content: number;
    readonly role: number;
    readonly folder: number;
    readonly conflict_fallback: number;
    readonly disagreement_penalty: number;
    readonly agreement_bonus: number;
    readonly min_confidence: number;
    readonly estimated_below: number;
  };
  readonly role_to_layer: Readonly<Record<string, GraphLayer>>;
  readonly folder_to_layer: Readonly<Record<string, GraphLayer>>;
}

export interface ViolationMatrixCell {
  readonly type: string;
  readonly severity: FindingSeverity;
}

export interface ViolationsYamlConfig {
  readonly version: string;
  readonly severity_weights: Readonly<Record<FindingSeverity, number>>;
  readonly matrix: Readonly<Record<string, Readonly<Record<string, ViolationMatrixCell | null>>>>;
  readonly content_rules: {
    readonly client_direct_db_severity: FindingSeverity;
    readonly client_baas_sdk_severity: FindingSeverity;
    readonly presentation_direct_db_severity: FindingSeverity;
    readonly mixed_handler_severity: FindingSeverity;
    readonly feature_internals_severity: FindingSeverity;
  };
}

export interface LoadedGraphConfigs {
  readonly layers: LayersYamlConfig;
  readonly violations: ViolationsYamlConfig;
  readonly combinedHash: string;
}

function locateConfigFile(name: string): string {
  const candidates = [
    path.resolve(process.cwd(), `packages/config/${name}`),
    path.resolve(process.cwd(), `../../packages/config/${name}`),
    path.resolve(process.cwd(), `../packages/config/${name}`),
  ];
  for (const c of candidates) if (fs.existsSync(/* turbopackIgnore: true */ c)) return c;
  throw new Error(`Unable to locate packages/config/${name}`);
}

let cached: LoadedGraphConfigs | null = null;

export function loadGraphConfigs(): LoadedGraphConfigs {
  if (cached) return cached;
  const layersRaw = fs.readFileSync(/* turbopackIgnore: true */ locateConfigFile("layers.yaml"), "utf8");
  const violRaw = fs.readFileSync(/* turbopackIgnore: true */ locateConfigFile("violations.yaml"), "utf8");
  const layers = yaml.load(layersRaw) as LayersYamlConfig;
  const violations = yaml.load(violRaw) as ViolationsYamlConfig;
  const combinedHash = crypto.createHash("sha256").update(`${layersRaw}\n---\n${violRaw}`).digest("hex");
  cached = { layers, violations, combinedHash };
  return cached;
}
