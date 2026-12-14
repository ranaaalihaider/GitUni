import type { FileMetricRecord, GraphLayer } from "@gituni/contracts";
import type { LayersYamlConfig } from "./config.ts";
import type { FileGraphMeta } from "./types.ts";

export interface LayerAssignment {
  readonly layer: GraphLayer;
  readonly confidence: number;
  readonly reason: string;
  readonly conflictNote: string | null;
}

interface LayerSignal {
  readonly layer: GraphLayer;
  readonly reason: string;
}

function detectArchitecturalPatternSignal(file: Omit<FileMetricRecord, "snapshot_id">, meta: FileGraphMeta | undefined): LayerSignal | null {
  // A workspace container such as services/<app> is not a business layer.
  const stem = file.path.replace(/^(?:apps|services|packages)\/[^/]+\//, "").replace(/\.[^.]+$/, "");
  if (/(?:ViewPresenter|Presenter)$/i.test(stem) || /(?:^|\/)presenters\//i.test(stem)) {
    return { layer: "logic", reason: "pattern: view presenter" };
  }
  if (/Controller$/i.test(stem) || /(?:^|\/)controllers\//i.test(stem)) {
    return { layer: "logic", reason: "pattern: controller" };
  }
  if (/(?:Repository|Dao|Dal)$/i.test(stem) || /(?:^|\/)(?:dal|dao|adapters\/db|persist)\//i.test(stem)) {
    return { layer: "data", reason: "pattern: data repository" };
  }
  if (/Model$/i.test(stem) && /(?:^|\/)(?:mvc|models|entities|db|data)\//i.test(stem)) {
    return { layer: "data", reason: "pattern: domain/ORM data model" };
  }
  if (/(?:Service|UseCase|Interactor)$/i.test(stem) || /(?:^|\/)(?:services|usecases|application)\//i.test(stem)) {
    return { layer: "logic", reason: "pattern: business service / use case" };
  }
  if (/Monolith$/i.test(stem) || (file.loc >= 220 && file.function_count >= 5 && Boolean(meta?.usesDirectDbClient))) {
    return { layer: "logic", reason: "pattern: mixed-layer procedural module (logic + DB)" };
  }
  return null;
}

function detectContentSignal(file: Omit<FileMetricRecord, "snapshot_id">, meta: FileGraphMeta | undefined): LayerSignal | null {
  if (file.role === "route_handler" || file.role === "server_action" || file.role === "middleware") {
    return { layer: "api", reason: `content: Next.js ${file.role}` };
  }
  if (meta?.hasJsx || file.component_count > 0) {
    // DR-03: JSX + DB access resolves to presentation so PRES_DB_DIRECT / CLIENT_DB_ACCESS trigger
    return { layer: "presentation", reason: meta?.hasJsx ? "content: renders JSX UI" : "content: defines React component" };
  }
  if (meta?.definesContext) return { layer: "state", reason: "content: defines React Context" };
  if (file.role === "hook") return { layer: "state", reason: "content: exports custom React hook" };
  if (file.role === "type_definition") return { layer: "shared", reason: "content: pure TypeScript type definitions" };
  return detectBackendSignal(file, meta);
}

function detectBackendSignal(file: Omit<FileMetricRecord, "snapshot_id">, meta: FileGraphMeta | undefined): LayerSignal | null {
  if (meta?.exportsDbClient) return { layer: "data", reason: "content: exports database client instance" };
  if (/(?:^|\/)(?:contracts|types|dto|dtos)\//i.test(file.path) && !meta?.usesDirectDbClient && !meta?.usesBaasClient) {
    return { layer: "shared", reason: "pattern: shared contracts or type definitions" };
  }
  if (file.is_entry_point && (file.role === "other" || file.role === "service")) {
    return { layer: "logic", reason: "application entry point" };
  }
  const patternHit = detectArchitecturalPatternSignal(file, meta);
  if (patternHit) return patternHit;
  if (meta?.usesDirectDbClient && file.role !== "util") {
    return { layer: "data", reason: "content: direct ORM/DB client access" };
  }
  return null;
}

function detectFolderSignal(folder: string, cfg: LayersYamlConfig): LayerSignal | null {
  const segs = folder.replace(/^(?:apps|services|packages)\/[^/]+\//, "").split("/").filter(Boolean).map((s) => s.toLowerCase());
  for (let i = segs.length - 1; i >= 0; i -= 1) {
    const seg = segs[i]!;
    const hit = cfg.folder_to_layer[seg];
    if (hit) return { layer: hit, reason: `folder: '${seg}/'` };
  }
  return null;
}

function detectRoleSignal(role: string, cfg: LayersYamlConfig): LayerSignal | null {
  const mapped = cfg.role_to_layer[role];
  if (!mapped || mapped === "unknown") return null;
  return { layer: mapped, reason: `role: ${role}` };
}

export function assignFileLayer(
  file: Omit<FileMetricRecord, "snapshot_id">,
  meta: FileGraphMeta | undefined,
  cfg: LayersYamlConfig
): LayerAssignment {
  if (file.is_test || file.is_config) {
    return { layer: "unknown", confidence: 1, reason: file.is_test ? "excluded: test file" : "excluded: config file", conflictNote: null };
  }
  const content = detectContentSignal(file, meta);
  const role = detectRoleSignal(file.role, cfg);
  const folder = detectFolderSignal(file.folder, cfg);

  const levels: ReadonlyArray<{ readonly signal: LayerSignal | null; readonly base: number }> = [
    { signal: content, base: cfg.confidence.content },
    { signal: role, base: cfg.confidence.role },
    { signal: folder, base: cfg.confidence.folder },
  ];

  const primaryIdx = levels.findIndex((l) => l.signal !== null);
  if (primaryIdx === -1) {
    return { layer: "unknown", confidence: 0.3, reason: "no layer signal matched", conflictNote: null };
  }
  const primary = levels[primaryIdx]!;
  let conf = primary.base;
  const conflicts: string[] = [];

  for (let i = primaryIdx + 1; i < levels.length; i += 1) {
    const lower = levels[i]!.signal;
    if (!lower) continue;
    if (lower.layer === primary.signal!.layer) {
      conf = Math.min(1, conf + cfg.confidence.agreement_bonus);
    } else {
      conf = Math.max(cfg.confidence.min_confidence, conf - cfg.confidence.disagreement_penalty);
      conflicts.push(`${lower.reason} suggested ${lower.layer}`);
    }
  }

  return {
    layer: primary.signal!.layer,
    confidence: Number(conf.toFixed(2)),
    reason: primary.signal!.reason,
    conflictNote: conflicts.length > 0 ? conflicts.join("; ") : null,
  };
}
