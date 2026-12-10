import type { DiagramSnapshotData } from "./types";
import { collectArchitecturalSignals, disambiguatedFileLabel } from "./arch-patterns";

export const GITDIAGRAM_ENGINE_VERSION = "2.0.0";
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
  const callPairs = new Set(data.edges.filter((e) => e.type === "calls" || e.type === "renders" || e.type === "api_call").map((e) => `${e.source_id}|${e.target_id}`));
  const edgeLines = data.edges
    .filter((e) => !e.meta.factual_barrel_hop && !e.is_type_only && e.type !== "external_use" && e.type !== "route_wraps")
    .filter((e) => !(e.type === "imports_runtime" && callPairs.has(`${e.source_id}|${e.target_id}`)))
    .slice(0, 85)
    .map((e) => `- ${e.source_id} --[${e.type}${e.is_violation ? ` !${e.violation_type}` : ""}]--> ${e.target_id}`);
  const dbModels = data.schemaEntities.filter((e) => e.kind.toLowerCase() !== "enum").map((e) => `${e.orm}:${e.name}`).slice(0, 20);
  const pkgs = data.nodes.filter((n) => n.kind === "external_package").map((n) => n.label).slice(0, 20);

  return [
    `Repository: ${data.repository.full_name} (${data.branch} @ ${data.commitSha.slice(0, 7)})`,
    `ORM/DB Stack: ${sig.dbStackLabel}`,
    `Files (${files.length}):`, ...fileLines,
    `Key Runtime Flows:`, ...edgeLines,
    `Database Models: ${dbModels.join(", ") || "None"}`,
    `External Packages: ${pkgs.join(", ") || "None"}`,
  ].join("\n");
}

function appendCleanFallbackEdges(edges: DiagramSnapshotData["edges"], fileToId: ReadonlyMap<string, string>, lines: string[]): void {
  const callPairs = new Set(edges.filter((e) => e.type === "calls" || e.type === "renders" || e.type === "api_call").map((e) => `${e.source_id}|${e.target_id}`));
  const seenEdge = new Set<string>();
  let eCount = 0;
  for (const e of edges) {
    if (e.meta.factual_barrel_hop || e.is_type_only || e.type === "external_use" || e.type === "route_wraps") continue;
    if (e.type === "imports_runtime" && callPairs.has(`${e.source_id}|${e.target_id}`)) continue;
    const s = fileToId.get(e.source_id);
    const t = fileToId.get(e.target_id);
    if (!s || !t || s === t) continue;
    const label = e.type === "imports_runtime" ? "uses" : e.type === "db_access" ? "queries" : e.type === "api_call" ? "fetches" : e.type;
    const key = `${s}|${t}|${label}`;
    if (seenEdge.has(key) || eCount >= 55) continue;
    seenEdge.add(key);
    lines.push(`  ${s} -->|"${cleanLabel(label, 18)}"| ${t}`);
    if (e.is_violation) lines.push(`  linkStyle ${eCount} stroke:#DC2626,stroke-width:2.5px`);
    eCount += 1;
  }
}

function buildDeterministicGitDiagram(data: DiagramSnapshotData): GitDiagramResult {
  const sig = collectArchitecturalSignals(data.nodes, data.edges, data.symbols);
  const files = data.nodes.filter((n) => n.kind === "file" && !n.is_test && !n.is_config);
  const tiers: Record<string, typeof files> = { ui: [], api: [], domain: [], data: [] };
  for (const f of files) {
    if (f.layer === "presentation" || f.layer === "state") tiers.ui!.push(f);
    else if (f.layer === "api" || f.role === "route_handler") tiers.api!.push(f);
    else if (f.layer === "data" || f.layer === "shared") tiers.data!.push(f);
    else tiers.domain!.push(f);
  }
  const fileToId = new Map<string, string>();
  const nodePaths: Record<string, string> = {};
  const lines: string[] = ["flowchart TD"];
  let idx = 0;
  const emitTier = (sgId: string, title: string, items: typeof files, cls: string) => {
    if (items.length === 0) return;
    lines.push(`  subgraph ${sgId}["${title}"]`);
    for (const f of items.slice(0, 14)) {
      const nid = `N${idx++}`;
      fileToId.set(f.id, nid);
      nodePaths[nid] = f.path;
      lines.push(`    ${nid}["${cleanLabel(disambiguatedFileLabel(f), 32)}"]:::${cls}`);
    }
    lines.push("  end");
  };
  emitTier("SG_UI", "User Interface", tiers.ui!, "frontend");
  emitTier("SG_API", "API Routes", tiers.api!, "api");
  emitTier("SG_DOM", "Domain Modules", tiers.domain!, "service");
  emitTier("SG_DATA", `Data and Shared (${sig.dbStackLabel})`, tiers.data!, "data");
  const dbModels = data.nodes.filter((n) => n.kind === "db_model");
  if (dbModels.length > 0) {
    lines.push(`  DB_MAIN[("${cleanLabel(sig.dbStackLabel, 24)} Database")]:::database`);
    for (const db of dbModels) fileToId.set(db.id, "DB_MAIN");
  }
  appendCleanFallbackEdges(data.edges, fileToId, lines);
  lines.push(
    "  classDef frontend fill:#DBEAFE,stroke:#3B82F6,color:#1E3A8A,stroke-width:1.5px",
    "  classDef api fill:#FEF3C7,stroke:#F59E0B,color:#78350F,stroke-width:1.5px",
    "  classDef service fill:#DCFCE7,stroke:#22C55E,color:#14532D,stroke-width:1.5px",
    "  classDef data fill:#FFE4E6,stroke:#F43F5E,color:#881337,stroke-width:1.5px",
    "  classDef database fill:#FECDD3,stroke:#E11D48,color:#881337,stroke-width:2px",
  );
  return {
    mermaidCode: lines.join("\n"),
    explanation: `System architecture blueprint of ${data.repository.full_name} organized into UI, API Routes, Domain Modules, and ${sig.dbStackLabel} Persistence.`,
    nodePaths,
    model: "deterministic-fallback",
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
  const normalized = stripped.replace(/^graph\s+(TD|TB|LR|RL)/i, "flowchart $1");
  if (!/^flowchart\s+(?:TD|TB|LR|RL)/i.test(normalized) || normalized.length < 40) return null;
  return normalized;
}

function extractTag(text: string, tag: string): string | null {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i").exec(text);
  return m?.[1]?.trim() ?? null;
}

const SYSTEM_PROMPT = [
  "You are GitDiagram (gitdiagram.com). Given a repository's real file tree, roles, layers, runtime flows, and database models, synthesize a clean, visual, high-level System Architecture Diagram in Mermaid `flowchart TD`.",
  "Output EXACTLY these three XML blocks (no extra commentary outside tags):",
  "<explanation>2 concise sentences explaining the architecture and key subsystems.</explanation>",
  "<mermaid>",
  "flowchart TD",
  "...",
  "</mermaid>",
  "<node_paths>{\"NodeId\":\"exact/file/path.ts\"}</node_paths>",
  "",
  "Diagram Design Rules (match gitdiagram.com quality):",
  "1. Put 1-2 user/actor circles at the very top when relevant, e.g. `User((\"User\"))`.",
  "2. Organize components into 4 clean, broad subgraphs: `User Interface`, `API Routes`, `Domain Modules`, and `Data and Shared` (NEVER create 1-file subgraphs).",
  "3. Give each box a clear human-readable name with its filename in brackets: `EventsPage[\"Events Page<br/>[page.tsx]\"]:::frontend`, `EventHub[\"Event Hub<br/>[eventHub.ts]\"]:::service`, `DB[(\"PostgreSQL Database<br/>[schema.prisma]\")]:::database`.",
  "4. Consolidate repetitive CRUD routes if there are many (e.g. `Venue Sponsor APIs<br/>[route.ts]`), and show a single consolidated Database cylinder node rather than 8 separate table boxes.",
  "5. Use concise semantic verbs on arrows: `uses`, `renders`, `fetches`, `posts to`, `calls`, `queries` (NEVER duplicate edges or emit `imports_runtime`).",
  "6. Include these pastel classDefs at the bottom and apply them to every node:",
  "   classDef frontend fill:#DBEAFE,stroke:#3B82F6,color:#1E3A8A,stroke-width:1.5px",
  "   classDef api fill:#FEF3C7,stroke:#F59E0B,color:#78350F,stroke-width:1.5px",
  "   classDef service fill:#DCFCE7,stroke:#22C55E,color:#14532D,stroke-width:1.5px",
  "   classDef data fill:#FFE4E6,stroke:#F43F5E,color:#881337,stroke-width:1.5px",
  "   classDef database fill:#FECDD3,stroke:#E11D48,color:#881337,stroke-width:2px",
  "7. Use ONLY real files and flows from the repository digest. NEVER emit `click` directives. Keep Mermaid syntax 100% valid.",
].join("\n");

function parseSafeNodePaths(rawJson: string | null, validFiles: Set<string>): Record<string, string> {
  const safePaths: Record<string, string> = {};
  if (!rawJson) return safePaths;
  try {
    const parsedPaths = JSON.parse(rawJson) as Record<string, unknown>;
    for (const [k, v] of Object.entries(parsedPaths)) {
      if (typeof v === "string" && validFiles.has(v)) safePaths[k] = v;
    }
  } catch {
    // Non-fatal: diagram still renders cleanly
  }
  return safePaths;
}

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
        reasoning_effort: "low",
        max_completion_tokens: 6000,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: digest },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) return buildDeterministicGitDiagram(data);
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = json.choices?.[0]?.message?.content?.trim();
    if (!content) return buildDeterministicGitDiagram(data);

    const rawMermaid = extractTag(content, "mermaid") ?? content;
    const cleanMermaid = sanitizeMermaidOutput(rawMermaid);
    if (!cleanMermaid) return buildDeterministicGitDiagram(data);

    const explanation = extractTag(content, "explanation") ?? `Interactive system architecture blueprint for ${data.repository.full_name}.`;
    const safePaths = parseSafeNodePaths(extractTag(content, "node_paths"), validFiles);
    return { mermaidCode: cleanMermaid, explanation, nodePaths: safePaths, model };
  } catch {
    return buildDeterministicGitDiagram(data);
  }
}
