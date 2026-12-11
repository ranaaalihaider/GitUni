import type { JobDiagnosticErrorClass, JobDiagnosticV1 } from "@gituni/contracts";
import {
  collectSecretEnvValues,
  normalizeRelativePath,
  redactDiagnosticText,
  sanitizeStackFrames,
} from "./redact.ts";

const ALLOWED_STAGES = new Set([
  "queued",
  "validating",
  "retrieving",
  "discovering",
  "parsing",
  "analyzing",
  "metrics",
  "relationships",
  "graph_building",
  "persisting",
  "processing",
  "failed",
]);

const MAX_DIAGNOSTIC_BYTES = 8 * 1024;
const FAILURE_CODE_RX = /^[A-Z0-9_]{3,60}$/;

export interface BuildDiagnosticInput {
  readonly failureCode: string;
  readonly stage: string;
  readonly errorClass: JobDiagnosticErrorClass;
  readonly retriable: boolean;
  readonly attempt: number;
  readonly workerId: string;
  readonly extractorVersion?: string;
  readonly rawMessage?: string;
  readonly rawStack?: string;
  readonly workDir?: string;
  readonly failingFile?: { readonly path: string; readonly line?: number };
  readonly diagnosticCode?: string;
  readonly http?: JobDiagnosticV1["http"];
  readonly counts?: JobDiagnosticV1["counts"];
  readonly limits?: JobDiagnosticV1["limits"];
  readonly timingsMs?: Readonly<Record<string, number>>;
  readonly envSecrets?: readonly string[];
}

function sanitizeCode(code: string): string {
  const cleaned = code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
  return FAILURE_CODE_RX.test(cleaned) ? cleaned : "ANALYSIS_FAILED";
}

function sanitizeStage(stage: string): string {
  const s = stage.trim().toLowerCase();
  return ALLOWED_STAGES.has(s) ? s : "processing";
}

function enforceByteCap(doc: JobDiagnosticV1): JobDiagnosticV1 {
  if (Buffer.byteLength(JSON.stringify(doc), "utf8") <= MAX_DIAGNOSTIC_BYTES) {
    return doc;
  }
  const withoutStack: JobDiagnosticV1 = {
    ...doc,
    stack: undefined,
    redaction: { ...doc.redaction, truncated: true },
  };
  if (Buffer.byteLength(JSON.stringify(withoutStack), "utf8") <= MAX_DIAGNOSTIC_BYTES) {
    return withoutStack;
  }
  return {
    ...withoutStack,
    message: withoutStack.message ? withoutStack.message.slice(0, 160) : undefined,
    redaction: { ...withoutStack.redaction, truncated: true },
  };
}

export function buildSanitizedDiagnostic(input: BuildDiagnosticInput): JobDiagnosticV1 {
  const envSecrets = input.envSecrets ?? collectSecretEnvValues();
  const isParseFamily = input.errorClass === "StaticAnalysisError";

  let rulesHit = 0;
  let guardHit = false;
  let safeMessage: string | undefined;

  // RL-ADM-16: parse-family errors drop raw compiler/parser message text so source snippets cannot leak
  if (isParseFamily) {
    safeMessage = input.diagnosticCode
      ? `Static analysis failed (${input.diagnosticCode.replace(/[^A-Za-z0-9_-]/g, "")}).`
      : "Static analysis parse failure (raw parser output omitted).";
  } else if (input.rawMessage) {
    const cleaned = redactDiagnosticText(input.rawMessage, envSecrets);
    rulesHit += cleaned.rulesHit;
    guardHit = guardHit || cleaned.guardHit;
    safeMessage = cleaned.text.slice(0, 500);
  }

  const stack = sanitizeStackFrames(input.rawStack, input.workDir);
  const failingFile = input.failingFile
    ? {
        path: normalizeRelativePath(input.failingFile.path, input.workDir),
        ...(typeof input.failingFile.line === "number" && input.failingFile.line > 0
          ? { line: Math.floor(input.failingFile.line) }
          : {}),
      }
    : undefined;

  const base: JobDiagnosticV1 = {
    schema: "job_diagnostic/1",
    failure_code: sanitizeCode(input.failureCode),
    stage: sanitizeStage(input.stage),
    error_class: input.errorClass,
    retriable: Boolean(input.retriable),
    attempt: Math.max(1, Math.min(3, Math.floor(input.attempt || 1))),
    max_attempts: 3,
    occurred_at: new Date().toISOString(),
    worker: {
      id: input.workerId.slice(0, 24),
      extractor_version: (input.extractorVersion ?? "1.0.0").slice(0, 32),
    },
    ...(input.http ? { http: input.http } : {}),
    ...(input.counts ? { counts: input.counts } : {}),
    ...(failingFile && failingFile.path ? { failing_file: failingFile } : {}),
    ...(input.limits ? { limits: input.limits } : {}),
    ...(input.timingsMs ? { timings_ms: input.timingsMs } : {}),
    ...(safeMessage ? { message: safeMessage } : {}),
    ...(stack.length > 0 ? { stack } : {}),
    redaction: { rules_hit: rulesHit, guard_hit: guardHit, truncated: false },
  };

  return enforceByteCap(base);
}
