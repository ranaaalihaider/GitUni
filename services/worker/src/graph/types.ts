import type {
  EdgeEvidenceItem,
  GraphEdgeType,
  GraphExecutionZone,
  GraphNodeKind,
  GraphUnresolvedKind,
} from "@gituni/contracts";

export interface RawRelationshipEdge {
  readonly sourceId: string;
  readonly targetId: string;
  readonly type: GraphEdgeType;
  readonly isTypeOnly: boolean;
  readonly isDynamic: boolean;
  readonly viaBarrel: boolean;
  readonly isEstimated?: boolean;
  readonly evidence: EdgeEvidenceItem;
  readonly meta?: Readonly<Record<string, unknown>>;
}

export interface RawUnresolvedItem {
  readonly sourceId: string;
  readonly kind: GraphUnresolvedKind;
  readonly expressionText: string;
  readonly reason: string;
  readonly file: string;
  readonly line: number;
}

export interface AuxiliaryNodeSpec {
  readonly id: string;
  readonly kind: Extract<GraphNodeKind, "external_package" | "db_model">;
  readonly label: string;
}

export interface FileGraphMeta {
  readonly path: string;
  readonly exportsDbClient: boolean;
  readonly usesDirectDbClient: boolean;
  readonly usesBaasClient: boolean;
  readonly browserFactory: boolean;
  readonly hasValidationLib: boolean;
  readonly definesContext: boolean;
  readonly hasJsx: boolean;
  readonly serverOnlyMarkers: readonly string[];
  readonly executionZone: GraphExecutionZone;
}

export const DIRECT_DB_PACKAGES = new Set([
  "@prisma/client", "prisma", "drizzle-orm", "mongoose", "knex",
  "firebase-admin", "pg", "mysql2", "better-sqlite3", "typeorm", "sequelize", "mongodb", "@vercel/postgres",
]);

export const BAAS_PACKAGES = new Set([
  "@supabase/supabase-js", "@supabase/ssr", "firebase", "firebase/firestore",
]);

export const SERVER_ONLY_PACKAGES = new Set([
  "server-only", "next/headers", "next/cookies", "fs", "node:fs", "fs/promises", "node:fs/promises",
  "child_process", "node:child_process", "crypto", "node:crypto", ...DIRECT_DB_PACKAGES,
]);

export const VALIDATION_PACKAGES = new Set([
  "zod", "yup", "joi", "valibot", "class-validator", "ajv",
]);
