import type { DiagramSnapshotData } from "./types";
import { collectArchitecturalSignals, disambiguatedFileLabel, smartSubsystemBucket } from "./arch-patterns";

export const GITDIAGRAM_ENGINE_VERSION = "1.0.0";
const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";

export interface GitDiagramResult {
  readonly mermaidCode: string;
  readonly explanation: string;
  readonly nodePaths: Readonly<Record<string, string>>;
  readonly model: string;
  readonly cached?: boolean;
}

function cleanLabel(raw: string, maxLen = 40): string {
  const s = raw.replace(/[\r\n\t]+/g, " ").replace(/["'`<>[\]{}()|;]/g, "").replace(/\s+/g, " ").trim();
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s || "Module";
}

function buildRepoArchitectureDigest(data: DiagramSnapshotData): string {
  const sig = collectArchitecturalSignals(data.nodes, data.edges, data.symbols);
  const files = data.nodes.filter((n) => n.kind === "file" && !n.is_test && !n.is_config);
  const fileLines = files.slice(0, 75).map((f) => {
    const verbs = sig.routeVerbsByPath.get(f.id);
    const vStr = verbs?.length ? ` [${verbs.join(",")}]` : "";
    return `- ${f.path} (role=${f.role}, layer=${f.layer}, zone=${f.execution_zone}, loc=${f.loc}${vStr})`;
  });
  const edgeLines = data.edges
    .filter((e) => !e.meta.factual_barrel_hop && !e.is_type_only && e.type !== "external_use" && e.type !== "route_wraps")
    .slice(0, 90)
    .map((e) => `- ${e.source_id} --[${e.type}${e.is_violation ? ` !${e.violation_type}` : ""}]--> ${e.target_id}`);
  const dbModels = data.schemaEntities.filter((e) => e.kind.toLowerCase() !== "enum").map((e) => `${e.orm}:${e.name}`).slice(0, 25);
  const pkgs = data.nodes.filter((n) => n.kind === "external_package").map((n) => n.label).slice(0, 25);

  return [
    `Repository: ${data.repository.full_name} (${data.branch} @ ${data.commitSha.slice(0, 7)})`,
    `ORM/DB Stack: ${sig.dbStackLabel}`,
    `Files (${files.length}):`, ...fileLines,
    `Key Dependencies:`, ...edgeLines,
    `Database Models: ${dbModels.join(", ") || "None"}`,
    `External Packages: ${pkgs.join(", ") || "None"}`,
  ].join("\n");
}

const LAYER_CLASS_MAP: Readonly<Record<string, string>> = { presentation: "frontend", api: "api", data: "data", logic: "service" };

function appendDeterministicEdges(edges: DiagramSnapshotData["edges"], fileToId: ReadonlyMap<string, string>, lines: string[]): void {
  const seenEdge = new Set<string>();
  let eCount = 0;
  for (const e of edges) {
    if (e.meta.factual_barrel_hop || e.is_type_only || e.type === "external_use" || e.type === "route_wraps") continue;
    const s = fileToId.get(e.source_id);
    const t = fileToId.get(e.target_id);
    if (!s || !t || s === t) continue;
    const key = `${s}|${t}|${e.type}`;
    if (seenEdge.has(key) || eCount >= 60) continue;
    seenEdge.add(key);
    lines.push(`  ${s} -->|"${cleanLabel(e.type, 20)}"| ${t}`);
    if (e.is_violation) lines.push(`  linkStyle ${eCount} stroke:#DC2626,stroke-width:2.5px`);
    eCount += 1;
  }
}

function buildDeterministicGitDiagram(data: DiagramSnapshotData): GitDiagramResult {
  const sig = collectArchitecturalSignals(data.nodes, data.edges, data.symbols);
  const files = data.nodes.filter((n) => n.kind === "file" && !n.is_test && !n.is_config);
  const byBucket = new Map<string, typeof files>();
  const fileToId = new Map<string, string>();
  const nodePaths: Record<string, string> = {};
  for (const f of files) { const b = smartSubsystemBucket(f); const l = byBucket.get(b) ?? []; l.push(f); byBucket.set(b, l); }

  const lines: string[] = ["flowchart TD"];
  let idx = 0;
  for (const [bucket, members] of [...byBucket.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const mid = `M${idx}`;
    const primary = members[0]!;
    nodePaths[mid] = primary.path;
    for (const m of members) fileToId.set(m.id, mid);
    lines.push(`  subgraph SG${idx}["${cleanLabel(bucket, 34)}"]`);
    lines.push(`    ${mid}["${cleanLabel(disambiguatedFileLabel(primary), 34)} (${members.length} files)"]:::${LAYER_CLASS_MAP[primary.layer] ?? "shared"}`);
    lines.push("  end");
    idx += 1;
  }

  const dbModels = data.nodes.filter((n) => n.kind === "db_model").slice(0, 8);
  if (dbModels.length > 0) {
    lines.push(`  subgraph SG_DB["${cleanLabel(sig.dbStackLabel, 28)} Persistence"]`);
    dbModels.forEach((db, i) => { fileToId.set(db.id, `DB${i}`); lines.push(`    DB${i}[("${cleanLabel(db.label, 28)}")]:::database`); });
    lines.push("  end");
  }

  appendDeterministicEdges(data.edges, fileToId, lines);
  lines.push(
    "  classDef frontend fill:#DBEAFE,stroke:#2563EB,color:#1E3A8A,stroke-width:1.5px",
    "  classDef api fill:#CFFAFE,stroke:#0891B2,color:#164E63,stroke-width:1.5px",
    "  classDef service fill:#DCFCE7,stroke:#16A34A,color:#14532D,stroke-width:1.5px",
    "  classDef data fill:#FEF3C7,stroke:#D97706,color:#78350F,stroke-width:1.5px",
    "  classDef database fill:#FDE68A,stroke:#B45309,color:#78350F,stroke-width:2px",
    "  classDef shared fill:#F1F5F9,stroke:#64748B,color:#1E293B,stroke-width:1.5px",
  );
  return {
    mermaidCode: lines.join("\n"),
    explanation: `System architecture blueprint of ${data.repository.full_name} across ${byBucket.size} subsystems and ${dbModels.length} ${sig.dbStackLabel} entities.`,
    nodePaths, model: "deterministic-fallback",
  };
}

function sanitizeMermaidOutput(raw: string): string | null {
  const stripped = raw
    .replace(/^```(?:mermaid)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .split(/\r?\n/)
    .filter((l) => !/^\s*click\s+/i.test(l))
    .join("\n")
    .trim();
  if (!/^flowchart\s+(?:TD|TB|LR|RL)/i.test(stripped) || stripped.length < 40) return null;
  return stripped;
}

const SYSTEM_PROMPT = [
  "You are the GitDiagram System Architecture Engine. Given a repository's real file tree, roles, layers, dependencies, and DB models, produce a crisp, comprehensive, GitDiagram.com-style interactive system architecture diagram in Mermaid `flowchart TD`.",
  "Return ONLY valid JSON with exact keys: {\"mermaid\": string, \"explanation\": string, \"nodePaths\": Record<string, string>}.",
  "Rules for `mermaid`:",
  "1. Start with `flowchart TD`. Group related components into 4-7 clean `subgraph` blocks (e.g. Client UI, App Router / Pages, API Routes, Core Services/MVC/Features, Data & ORM, Database).",
  "2. Every node MUST use a simple alphanumeric ID (`N1`, `UI_Board`, `API_Flights`) and quoted label: `ID[\"Short Clear Label\"]` (or `ID[(\"Model\")]` for DB entities). NEVER use raw quotes, parentheses, or brackets inside labels.",
  "3. Every arrow MUST have a concise quoted label: `A -->|\"REST / JSON\"| B`. Highlight real layer violations using `linkStyle <idx> stroke:#DC2626,stroke-width:2.5px`.",
  "4. Include clean pastel `classDef` definitions (`frontend`, `api`, `service`, `data`, `database`, `shared`) and apply them via `:::className`. NEVER emit `click` directives.",
  "5. ONLY include real components, routes, patterns, and DB models present in the provided repository digest. Zero invented files or services.",
  "6. Populate `nodePaths` mapping each Mermaid node ID to its primary real file path from the digest.",
].join("\n");

export async function generateGitDiagramSystemArchitecture(data: DiagramSnapshotData): Promise<GitDiagramResult> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return buildDeterministicGitDiagram(data);

  const model = process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
  const digest = buildRepoArchitectureDigest(data);
  const validFiles = new Set(data.nodes.filter((n) => n.kind === "file").map((n) => n.path));

  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_completion_tokens: 3200,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: digest },
        ],
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return buildDeterministicGitDiagram(data);
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = json.choices?.[0]?.message?.content?.trim();
    if (!content) return buildDeterministicGitDiagram(data);
    const parsed = JSON.parse(content) as { mermaid?: string; explanation?: string; nodePaths?: Record<string, string> };
    const cleanMermaid = parsed.mermaid ? sanitizeMermaidOutput(parsed.mermaid) : null;
    if (!cleanMermaid) return buildDeterministicGitDiagram(data);

    const safePaths: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed.nodePaths ?? {})) {
      if (typeof v === "string" && validFiles.has(v)) safePaths[k] = v;
    }
    return {
      mermaidCode: cleanMermaid,
      explanation: typeof parsed.explanation === "string" && parsed.explanation.trim() ? parsed.explanation.trim() : `Interactive system architecture blueprint for ${data.repository.full_name}.`,
      nodePaths: safePaths,
      model,
    };
  } catch {
    return buildDeterministicGitDiagram(data);
  }
}
