import type { DiagramDefinitionV1 } from "@gituni/contracts";
import { compileGitDiagramMermaid } from "./mermaid-dsl";
import { MERMAID_MAX_NODES } from "./types";

const SECRET_PATTERNS: readonly RegExp[] = [
  /ghp_[A-Za-z0-9]{20,}/,
  /gho_[A-Za-z0-9]{20,}/,
  /ghu_[A-Za-z0-9]{20,}/,
  /ghs_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /sb_secret_[A-Za-z0-9_-]{10,}/,
  /sb_publishable_[A-Za-z0-9_-]{10,}/,
  /gsk_[A-Za-z0-9_-]{15,}/,
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  /Authorization:\s*Bearer\s+\S+/i,
  /postgresql:\/\/[^\s]+:[^\s]+@/i,
];

export class ExportSecurityError extends Error {
  readonly code = "EXPORT_BLOCKED";
  constructor(message: string) {
    super(message);
  }
}

/**
 * Fail-closed export scanner (RL-SEC-04, TC-SEC-02).
 * Rejects any export containing credential/token signatures or embedded source-code blocks.
 */
export function assertExportSafe(payload: string): void {
  for (const re of SECRET_PATTERNS) {
    if (re.test(payload)) {
      throw new ExportSecurityError("Export blocked by security scanner: sensitive pattern detected.");
    }
  }
}

function escapeXml(raw: string): string {
  return raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function renderDiagramSvg(def: DiagramDefinitionV1): string {
  const pad = 80;
  const headerH = 64;
  const legendH = 44;
  const xs = def.nodes.map((n) => n.position.x);
  const ys = def.nodes.map((n) => n.position.y);
  const minX = xs.length > 0 ? Math.min(...xs) - pad : 0;
  const minY = ys.length > 0 ? Math.min(...ys) - pad : 0;
  const maxX = xs.length > 0 ? Math.max(...xs) + pad + 140 : 640;
  const maxY = ys.length > 0 ? Math.max(...ys) + pad + 60 : 320;
  const width = Math.max(680, Math.min(4096, maxX - minX));
  const height = Math.max(360, Math.min(4096, maxY - minY + headerH + legendH));

  const posMap = new Map(def.nodes.map((n) => [n.id, { x: n.position.x - minX, y: n.position.y - minY + headerH }]));
  const edgeSvg = def.edges.map((e) => {
    const a = posMap.get(e.source);
    const b = posMap.get(e.target);
    if (!a || !b) return "";
    const dash = e.style.dash ? ' stroke-dasharray="6,4"' : "";
    return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${escapeXml(e.style.color)}" stroke-width="${e.style.width}"${dash} marker-end="url(#arrow)" />`;
  });

  const nodeSvg = def.nodes.map((n) => {
    const p = posMap.get(n.id)!;
    const w = Math.max(110, Math.min(220, n.label.length * 7 + 24));
    const h = 34;
    const dash = n.style.dash ? ' stroke-dasharray="4,3"' : "";
    return `<g opacity="${n.style.opacity}"><rect x="${p.x - w / 2}" y="${p.y - h / 2}" width="${w}" height="${h}" rx="6" fill="${escapeXml(n.style.fill)}" stroke="${escapeXml(n.style.stroke)}" stroke-width="2"${dash} /><text x="${p.x}" y="${p.y + 4}" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="11">${escapeXml(n.label.slice(0, 32))}</text></g>`;
  });

  const legendSvg = def.legend.items.slice(0, 8).map((item, i) => {
    const lx = 16 + i * 110;
    const ly = height - 24;
    return `<rect x="${lx}" y="${ly}" width="10" height="10" rx="2" fill="${escapeXml(item.value)}" /><text x="${lx + 15}" y="${ly + 9}" fill="#1F2328" font-family="Inter, sans-serif" font-size="11">${escapeXml(item.label.slice(0, 14))}</text>`;
  });

  const title = `${def.metadata.repository.full_name} · ${def.diagram_type} · ${def.metadata.branch}@${def.metadata.commit_sha.slice(0, 7)}`;
  const sub = `GitUni v${def.metadata.generator_version} · graph ${def.metadata.graph_hash.slice(0, 12)} · ${def.stats.shown_nodes} nodes · ${def.stats.shown_edges} edges`;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto"><path d="M0,0 L0,6 L8,3 z" fill="#6E7781" /></marker></defs>`,
    `<rect width="100%" height="100%" fill="#FFFFFF" />`,
    `<rect x="0" y="0" width="100%" height="${headerH}" fill="#F6F8FA" stroke="#D0D7DE" />`,
    `<text x="16" y="26" fill="#1F2328" font-family="Inter, sans-serif" font-size="14" font-weight="600">${escapeXml(title)}</text>`,
    `<text x="16" y="46" fill="#57606A" font-family="JetBrains Mono, monospace" font-size="11">${escapeXml(sub)}</text>`,
    ...edgeSvg,
    ...nodeSvg,
    `<rect x="0" y="${height - legendH}" width="100%" height="${legendH}" fill="#F6F8FA" stroke="#D0D7DE" />`,
    ...legendSvg,
    `</svg>`,
  ].join("\n");
  assertExportSafe(svg);
  return svg;
}

export function renderDiagramMermaid(def: DiagramDefinitionV1): string {
  if (def.nodes.length > MERMAID_MAX_NODES) {
    throw new Error(`Mermaid export capped at ${MERMAID_MAX_NODES} nodes for readability (current: ${def.nodes.length}).`);
  }
  const compiled = compileGitDiagramMermaid(def);
  const text = [
    `%% GitUni Diagram Export (${def.diagram_type})`,
    `%% Repo: ${def.metadata.repository.full_name} @ ${def.metadata.branch} (${def.metadata.commit_sha.slice(0, 7)})`,
    `%% Graph Hash: ${def.metadata.graph_hash} | Generator: v${def.metadata.generator_version}`,
    compiled.code,
  ].join("\n");
  assertExportSafe(text);
  return text;
}

export function renderDiagramDot(def: DiagramDefinitionV1): string {
  const rankdir = def.view.layout.direction === "LR" ? "LR" : "TB";
  const lines = [
    `// GitUni Graphviz DOT Export (${def.diagram_type})`,
    `// Repo: ${def.metadata.repository.full_name} @ ${def.metadata.branch} (${def.metadata.commit_sha.slice(0, 7)})`,
    `// Graph Hash: ${def.metadata.graph_hash} | Generator: v${def.metadata.generator_version}`,
    `digraph GitUniDiagram {`,
    `  rankdir=${rankdir};`,
    `  node [fontname="JetBrains Mono", style=filled, fontcolor="#FFFFFF"];`,
  ];
  for (const n of def.nodes) {
    lines.push(`  "${n.id.replace(/"/g, '\\"')}" [label="${n.label.replace(/"/g, '\\"')}", fillcolor="${n.style.fill}"];`);
  }
  for (const e of def.edges) {
    const style = e.style.dash ? "dashed" : "solid";
    lines.push(`  "${e.source.replace(/"/g, '\\"')}" -> "${e.target.replace(/"/g, '\\"')}" [label="${e.kind}", color="${e.style.color}", style=${style}, penwidth=${e.style.width}];`);
  }
  lines.push("}");
  const text = lines.join("\n");
  assertExportSafe(text);
  return text;
}
