import { assertExportSafe } from "@/lib/diagrams/exporters";
import type { ArchitectureWikiModel } from "./synthesize";

function renderOverviewAndLayers(wiki: ArchitectureWikiModel): string[] {
  return [
    `# Architecture Map — ${wiki.repositoryName}`, "",
    `> Generated deterministically by GitUni · Branch \`${wiki.branch}\` @ \`${wiki.commitSha.slice(0, 7)}\` · Graph Hash \`${wiki.graphHash.slice(0, 12)}\``, "",
    "## 1. System Overview", wiki.summaryText, "",
    "| Metric | Value |", "|---|---|",
    `| Router / Stack | ${wiki.routerProfile} |`,
    `| Total SLOC | ${wiki.metrics.totalSloc.toLocaleString()} |`,
    `| Avg Cyclomatic Complexity | ${wiki.metrics.avgCc} (max ${wiki.metrics.maxCc}) |`,
    `| Maintainability Index | ${wiki.metrics.avgMi} / 100 |`,
    `| Tech Debt Rating (Est.) | ${wiki.metrics.techDebtRating} (${wiki.metrics.techDebtRatioEst}%) |`,
    `| Runtime Cycles | ${wiki.cyclesCount} |`,
    `| Database Entities | ${wiki.schemaEntityCount} |`, "",
    "## 2. Architectural Layers & Directional Rules (ArchMap Guardrails)",
    "| Layer | Files | Share | Allowed Outgoing Dependencies |", "|---|---:|---:|---|",
    ...wiki.layers.map((l) => `| \`${l.layer}\` | ${l.fileCount} | ${l.sharePct}% | ${l.allowedTargets.join(", ")} |`), "",
  ];
}

function renderSubsystemsAndRisks(wiki: ArchitectureWikiModel): string[] {
  return [
    "## 3. Subsystems & Stability Index (Arkit / DeepWiki Modules)",
    "| Subsystem | Layer | Files | LOC | Instability (I) | Violations | Depends On |", "|---|---|---:|---:|---:|---:|---|",
    ...wiki.subsystems.map((s) => `| \`${s.name}\` | ${s.primaryLayer} | ${s.fileCount} | ${s.totalLoc} | ${s.instabilityAvg} | ${s.violationCount} | ${s.dependsOn.slice(0, 4).join(", ") || "—"} |`), "",
    "## 4. Entry Points & Route Handlers",
    ...(wiki.entryPoints.length === 0 ? ["- No Next.js entry points detected."] : wiki.entryPoints.slice(0, 30).map((e) => `- \`${e.path}\` (${e.role}, ${e.zone} zone, ${e.outgoingCount} outgoing deps)`)), "",
    "## 5. Key Hubs, God Modules & Active Architectural Risks",
    `- **Top Hubs:** ${wiki.hubs.map((h) => `\`${h.path}\``).join(", ") || "None"}`,
    `- **God Modules (≥300 LOC, high fan-in/out):** ${wiki.godModules.map((g) => `\`${g.path}\``).join(", ") || "None"}`,
    ...(wiki.topViolations.length === 0 ? ["- **Architectural Violations:** None detected."] : wiki.topViolations.slice(0, 20).map((v) => `- **[${v.severity.toUpperCase()} · ${v.rule_id}]** ${v.title}${v.path ? ` (\`${v.path}\`)` : ""}`)), "",
    "## 6. Database Models & Type Contracts",
    ...(wiki.schemaEntities.length === 0 ? ["- No ORM/SQL schema entities detected."] : wiki.schemaEntities.slice(0, 25).map((e) => `- \`${e.name}\` (${e.orm}, ${e.fieldCount} fields) — \`${e.sourcePath}\``)),
  ];
}

/**
 * Generates an ArchMap-inspired machine- and human-readable ARCHITECTURE.md summary
 * verified through the fail-closed secret scanner.
 */
export function renderArchMapMarkdown(wiki: ArchitectureWikiModel): string {
  const md = [...renderOverviewAndLayers(wiki), ...renderSubsystemsAndRisks(wiki)].join("\n");
  assertExportSafe(md);
  return md;
}
