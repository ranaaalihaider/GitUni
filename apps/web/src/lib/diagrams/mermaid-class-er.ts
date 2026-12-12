import type { DiagramDefinitionV1, DiagramEdge } from "@gituni/contracts";
import { cleanIdentifier, cleanText, type CompiledMermaidDiagram } from "./mermaid-common";
import { selectTopNodesAndEdges } from "./mermaid-select";

const ER_MAX_NODES = 60;
const CLASS_MAX_NODES = 64;

function formatMermaidClassMember(raw: string, isMethod: boolean): string {
  const vis = /^[+\-#]/.test(raw) ? raw[0]! : "+";
  const safe = raw.replace(/^[+\-#]/, "").trim().replace(/<([^<>]+)>/g, "~$1~").replace(/[{}|;"'`[\]]/g, "").replace(/\s+/g, " ").trim();
  if (!isMethod) {
    const [namePart, typePart] = safe.split(":").map((s) => s.trim());
    const cleanName = cleanIdentifier(namePart ?? "field", "field").slice(0, 26);
    const cleanType = typePart ? typePart.replace(/[^a-zA-Z0-9_~?, ]/g, "").trim().slice(0, 22) : "";
    return cleanType ? `${vis}${cleanName} : ${cleanType}` : `${vis}${cleanName}`;
  }
  const pStart = safe.indexOf("(");
  const pEnd = safe.lastIndexOf(")");
  const fnName = cleanIdentifier(pStart > 0 ? safe.slice(0, pStart) : safe.replace(/\(\)$/, ""), "method").slice(0, 26);
  const cleanParams = (pStart > 0 && pEnd > pStart ? safe.slice(pStart + 1, pEnd) : "").replace(/[^a-zA-Z0-9_:,?~ ]/g, "").trim().slice(0, 34);
  const cleanRet = (pEnd > 0 ? safe.slice(pEnd + 1).replace(/^:\s*/, "") : "").replace(/[^a-zA-Z0-9_~?]/g, "").trim().slice(0, 28);
  return cleanRet ? `${vis}${fnName}(${cleanParams}) ${cleanRet}` : `${vis}${fnName}(${cleanParams})`;
}

const CLASS_STYLE_BY_STEREO: Readonly<Record<string, { readonly fill: string; readonly stroke: string }>> = {
  interface: { fill: "#DCFCE7", stroke: "#16A34A" },
  enum: { fill: "#FEF3C7", stroke: "#D97706" },
  type: { fill: "#F3E8FF", stroke: "#7C3AED" },
  service: { fill: "#CFFAFE", stroke: "#0891B2" },
  repository: { fill: "#E0F2FE", stroke: "#0284C7" },
  monolith: { fill: "#FFE4E6", stroke: "#E11D48" },
  entity: { fill: "#FEF3C7", stroke: "#B45309" },
};

export function compileClassMermaid(def: DiagramDefinitionV1): CompiledMermaidDiagram {
  const { nodes, edges, truncated } = selectTopNodesAndEdges(def, CLASS_MAX_NODES, 150);
  const lines: string[] = ["classDiagram"];
  const idToDiagramNode: Record<string, string> = {};
  const nodeToClassId = new Map<string, string>();
  const usedIds = new Set<string>();

  nodes.forEach((n, idx) => {
    let cid = cleanIdentifier(n.label, `Type_${idx}`);
    while (usedIds.has(cid)) cid = `${cid}_${idx}`;
    usedIds.add(cid);
    nodeToClassId.set(n.id, cid);
    idToDiagramNode[cid] = n.id;

    const stereo = String(n.attrs.stereotype ?? "class");
    const members = Array.isArray(n.attrs.members) ? (n.attrs.members as string[]).slice(0, 14) : [];
    const methods = Array.isArray(n.attrs.methods) ? (n.attrs.methods as string[]).slice(0, 12) : [];
    lines.push(`  class ${cid} {`);
    lines.push(`    <<${cleanText(stereo, 18)}>>`);
    for (const m of members) lines.push(`    ${formatMermaidClassMember(m, false)}`);
    for (const fn of methods) lines.push(`    ${formatMermaidClassMember(fn, true)}`);
    lines.push("  }");

    const palette = CLASS_STYLE_BY_STEREO[stereo] ?? { fill: "#DBEAFE", stroke: "#2563EB" };
    lines.push(`  style ${cid} fill:${palette.fill},stroke:${palette.stroke},stroke-width:1.5px,color:#1F2328`);
  });

  const orderedEdges: DiagramEdge[] = [];
  for (const e of edges) {
    const src = nodeToClassId.get(e.source);
    const tgt = nodeToClassId.get(e.target);
    if (!src || !tgt || src === tgt) continue;
    orderedEdges.push(e);
    if (e.kind === "extends") lines.push(`  ${tgt} <|-- ${src} : extends`);
    else if (e.kind === "implements") lines.push(`  ${tgt} <|.. ${src} : implements`);
    else if (e.kind === "composes") lines.push(`  ${src} *-- ${tgt} : composes`);
    else if (e.kind === "queries") lines.push(`  ${src} ..> ${tgt} : queries`);
    else lines.push(`  ${src} ..> ${tgt} : uses`);
  }

  return { code: lines.join("\n"), idToDiagramNode, orderedEdges, truncated, renderedNodes: nodes.length, renderedEdges: orderedEdges.length };
}

export function compileErMermaid(def: DiagramDefinitionV1): CompiledMermaidDiagram {
  const { nodes, edges, truncated } = selectTopNodesAndEdges(def, ER_MAX_NODES, 160);
  const lines: string[] = ["erDiagram"];
  const idToDiagramNode: Record<string, string> = {};
  const nodeToEntity = new Map<string, string>();
  const used = new Set<string>();

  nodes.forEach((n, idx) => {
    const rawName = String(n.attrs.entity ?? n.label.split(" ")[0] ?? `Entity_${idx}`);
    let eid = cleanIdentifier(rawName, `Entity_${idx}`);
    while (used.has(eid)) eid = `${eid}_${idx}`;
    used.add(eid);
    nodeToEntity.set(n.id, eid);
    idToDiagramNode[eid] = n.id;

    const rawFields = Array.isArray(n.attrs.fields) ? (n.attrs.fields as string[]).slice(0, 12) : [];
    if (rawFields.length === 0) {
      lines.push(`  ${eid}`);
    } else {
      lines.push(`  ${eid} {`);
      for (const f of rawFields) {
        const isPk = f.startsWith("PK ");
        const rest = isPk ? f.slice(3) : f;
        const [fname, ftype] = rest.split(":").map((p) => p.trim());
        const safeT = cleanIdentifier(ftype ?? "string", "string").slice(0, 18);
        const safeN = cleanIdentifier(fname ?? "field", "field").slice(0, 22);
        lines.push(`    ${safeT} ${safeN}${isPk ? " PK" : ""}`);
      }
      lines.push("  }");
    }
  });

  const orderedEdges: DiagramEdge[] = [];
  for (const e of edges) {
    const src = nodeToEntity.get(e.source);
    const tgt = nodeToEntity.get(e.target);
    if (!src || !tgt) continue;
    orderedEdges.push(e);
    const k = e.kind.toLowerCase();
    const rel = k === "1:1" || k === "one_to_one" ? "||--||" : k === "n:m" || k === "many_to_many" ? "}o--o{" : k === "n:1" || k === "many_to_one" ? "}o--||" : "||--o{";
    lines.push(`  ${src} ${rel} ${tgt} : "${cleanText(String(e.attrs.label ?? e.kind), 22)}"`);
  }

  return { code: lines.join("\n"), idToDiagramNode, orderedEdges, truncated, renderedNodes: nodes.length, renderedEdges: orderedEdges.length };
}
