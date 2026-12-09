import fs from "node:fs";
import path from "node:path";

export interface ExtractedSchemaField {
  readonly entityName: string;
  readonly name: string;
  readonly dataType: string;
  readonly isPk: boolean;
  readonly isNullable: boolean;
  readonly isUnique: boolean;
  readonly isList: boolean;
  readonly defaultExpr: string | null;
  readonly line: number;
}

export interface ExtractedSchemaEntity {
  readonly orm: "prisma" | "drizzle" | "sql" | "typeorm" | "sequelize" | "mongoose";
  readonly name: string;
  readonly kind: "model" | "table" | "enum" | "collection";
  readonly sourcePath: string;
  readonly startLine: number;
}

export interface ExtractedSchemaRelation {
  readonly fromEntity: string;
  readonly toEntity: string;
  readonly fromFields: readonly string[];
  readonly toFields: readonly string[];
  readonly cardinality: "1:1" | "1:N" | "N:M";
  readonly kind: string;
  readonly sourcePath: string;
  readonly line: number;
}

export interface ExtractedSchemaResult {
  readonly entities: readonly ExtractedSchemaEntity[];
  readonly fields: readonly ExtractedSchemaField[];
  readonly relations: readonly ExtractedSchemaRelation[];
}

interface SchemaAcc {
  entities: ExtractedSchemaEntity[];
  fields: ExtractedSchemaField[];
  relations: ExtractedSchemaRelation[];
}

function parsePrismaFieldLine(
  ctx: { readonly model: string; readonly relPath: string; readonly lineNo: number; readonly modelNames: ReadonlySet<string> },
  line: string,
  acc: SchemaAcc
): void {
  const m = /^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s+([A-Za-z_][A-Za-z0-9_]*)(\[\]|\?)?(.*)$/.exec(line);
  if (!m?.[1] || !m[2]) return;
  const [, fieldName, rawType, mod = "", rest = ""] = m;
  if (ctx.modelNames.has(rawType)) {
    const fFields = /fields:\s*\[([^\]]+)\]/.exec(rest)?.[1]?.split(",").map((s) => s.trim()) ?? [fieldName];
    const rFields = /references:\s*\[([^\]]+)\]/.exec(rest)?.[1]?.split(",").map((s) => s.trim()) ?? ["id"];
    acc.relations.push({
      fromEntity: ctx.model, toEntity: rawType, fromFields: fFields, toFields: rFields,
      cardinality: mod === "[]" ? "1:N" : "1:1", kind: "prisma_relation", sourcePath: ctx.relPath, line: ctx.lineNo,
    });
    return;
  }
  acc.fields.push({
    entityName: ctx.model, name: fieldName, dataType: rawType,
    isPk: /@id\b/.test(rest), isNullable: mod === "?", isUnique: /@unique\b/.test(rest),
    isList: mod === "[]", defaultExpr: /@default\(([^)]+)\)/.exec(rest)?.[1] ?? null, line: ctx.lineNo,
  });
}

function parsePrismaSchema(relPath: string, text: string, acc: SchemaAcc): void {
  const lines = text.split(/\r?\n/);
  const modelNames = new Set<string>();
  for (const l of lines) {
    const m = /^\s*model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/.exec(l);
    if (m?.[1]) modelNames.add(m[1]);
  }
  let currentModel: string | null = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const header = /^\s*(model|enum)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/.exec(line);
    if (header?.[1] && header[2]) {
      currentModel = header[1] === "model" ? header[2] : null;
      acc.entities.push({ orm: "prisma", name: header[2], kind: header[1] === "enum" ? "enum" : "model", sourcePath: relPath, startLine: i + 1 });
    } else if (/^\s*\}/.test(line)) {
      currentModel = null;
    } else if (currentModel) {
      parsePrismaFieldLine({ model: currentModel, relPath, lineNo: i + 1, modelNames }, line, acc);
    }
  }
}

function parseSqlSchema(relPath: string, text: string, acc: SchemaAcc): void {
  const tableRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"?[a-zA-Z0-9_]+"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*\(([\s\S]*?)\);/gi;
  let match: RegExpExecArray | null;
  while ((match = tableRe.exec(text)) !== null) {
    const tableName = match[1];
    if (!tableName) continue;
    const startLine = text.slice(0, match.index).split(/\r?\n/).length;
    acc.entities.push({ orm: "sql", name: tableName, kind: "table", sourcePath: relPath, startLine });
    for (const [idx, raw] of (match[2] ?? "").split(/\r?\n/).entries()) {
      const trimmed = raw.trim().replace(/,$/, "");
      if (!trimmed || trimmed.startsWith("--") || /^(PRIMARY|UNIQUE|CHECK|CONSTRAINT|FOREIGN)\b/i.test(trimmed)) continue;
      const col = /^"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+([a-zA-Z0-9_()[\]]+)(.*)$/.exec(trimmed);
      if (!col?.[1] || !col[2]) continue;
      const [, colName, colType, rest = ""] = col;
      acc.fields.push({ entityName: tableName, name: colName, dataType: colType, isPk: /PRIMARY\s+KEY/i.test(rest), isNullable: !/NOT\s+NULL/i.test(rest), isUnique: /\bUNIQUE\b/i.test(rest), isList: colType.includes("[]"), defaultExpr: /DEFAULT\s+([^\s,]+)/i.exec(rest)?.[1] ?? null, line: startLine + idx });
      const ref = /REFERENCES\s+(?:"?[a-zA-Z0-9_]+"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*\("?([a-zA-Z_][a-zA-Z0-9_]*)"?\)/i.exec(rest);
      if (ref?.[1]) acc.relations.push({ fromEntity: tableName, toEntity: ref[1], fromFields: [colName], toFields: [ref[2] ?? "id"], cardinality: "1:N", kind: "sql_fk", sourcePath: relPath, line: startLine + idx });
    }
  }
}

function parseDrizzleSchema(relPath: string, text: string, acc: SchemaAcc): void {
  const re = /(?:pgTable|mysqlTable|sqliteTable)\s*\(\s*["']([^"']+)["']\s*,\s*\{([\s\S]*?)\}\s*(?:,|\))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (!m[1]) continue;
    const startLine = text.slice(0, m.index).split(/\r?\n/).length;
    acc.entities.push({ orm: "drizzle", name: m[1], kind: "table", sourcePath: relPath, startLine });
    for (const line of (m[2] ?? "").split(/\r?\n/)) {
      const f = /^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\((.*)$/.exec(line);
      if (!f?.[1] || !f[2]) continue;
      const [, fieldName, colType, rest = ""] = f;
      acc.fields.push({ entityName: m[1], name: fieldName, dataType: colType, isPk: /primaryKey\(\)/.test(rest), isNullable: !/notNull\(\)/.test(rest), isUnique: /unique\(\)/.test(rest), isList: false, defaultExpr: null, line: startLine });
      const ref = /\.references\(\s*\(\)\s*=>\s*([a-zA-Z_][a-zA-Z0-9_]*)\.([a-zA-Z_][a-zA-Z0-9_]*)/.exec(rest);
      if (ref?.[1]) acc.relations.push({ fromEntity: m[1], toEntity: ref[1], fromFields: [fieldName], toFields: [ref[2] ?? "id"], cardinality: "1:N", kind: "drizzle_fk", sourcePath: relPath, line: startLine });
    }
  }
}

function parseTypeOrmAndMongoose(relPath: string, text: string, acc: SchemaAcc): void {
  const patterns: ReadonlyArray<readonly [RegExp, ExtractedSchemaEntity["orm"], ExtractedSchemaEntity["kind"]]> = [
    [/@Entity\([^)]*\)\s*(?:export\s+)?class\s+([A-Za-z_][A-Za-z0-9_]*)/g, "typeorm", "model"],
    [/sequelize\.define\s*\(\s*["']([^"']+)["']/g, "sequelize", "model"],
    [/mongoose\.model(?:<[^>]+>)?\s*\(\s*["']([^"']+)["']/g, "mongoose", "collection"],
  ];
  for (const [re, orm, kind] of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      if (!m[1]) continue;
      acc.entities.push({ orm, name: m[1], kind, sourcePath: relPath, startLine: text.slice(0, m.index).split(/\r?\n/).length });
    }
  }
}

export function extractDatabaseSchemas(repoRoot: string, candidatePaths: readonly string[]): ExtractedSchemaResult {
  const acc: SchemaAcc = { entities: [], fields: [], relations: [] };
  for (const rel of candidatePaths) {
    try {
      const text = fs.readFileSync(path.join(repoRoot, rel), "utf8");
      if (rel.endsWith(".prisma")) parsePrismaSchema(rel, text, acc);
      else if (rel.endsWith(".sql")) parseSqlSchema(rel, text, acc);
      else {
        if (/(?:pgTable|mysqlTable|sqliteTable)\s*\(/.test(text)) parseDrizzleSchema(rel, text, acc);
        parseTypeOrmAndMongoose(rel, text, acc);
      }
    } catch {
      // Skip unreadable schema candidate safely
    }
  }
  return acc;
}
