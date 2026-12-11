import type pg from "pg";
import type { JobDiagnosticErrorClass, JobDiagnosticV1 } from "@gituni/contracts";
import { buildSanitizedDiagnostic } from "./build-diagnostic.ts";

export interface RecordJobFailureParams {
  readonly jobId: string;
  readonly stage: string;
  readonly attempt: number;
  readonly workerId: string;
  readonly extractorVersion?: string;
  readonly workDir?: string;
  readonly failureCode: string;
  readonly safeMessage: string;
  readonly isRetriable: boolean;
  readonly errorClass: JobDiagnosticErrorClass;
  readonly rawError?: unknown;
  readonly counts?: JobDiagnosticV1["counts"];
  readonly timingsMs?: Readonly<Record<string, number>>;
}

function buildFallbackDiagnostic(params: RecordJobFailureParams): JobDiagnosticV1 {
  return {
    schema: "job_diagnostic/1",
    failure_code: params.failureCode,
    stage: params.stage,
    error_class: params.errorClass,
    retriable: params.isRetriable,
    attempt: params.attempt,
    max_attempts: 3,
    occurred_at: new Date().toISOString(),
    redaction: { rules_hit: 0, guard_hit: true, truncated: false },
  };
}

async function persistFailureTx(
  pool: pg.Pool,
  params: RecordJobFailureParams,
  diagnostic: JobDiagnosticV1,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE public.analysis_jobs
       SET status = 'failed', stage = 'failed', failure_code = $2, failure_message = $3, is_retriable = $4, finished_at = now()
       WHERE id = $1`,
      [params.jobId, diagnostic.failure_code, params.safeMessage, params.isRetriable],
    );
    await client.query(
      `INSERT INTO public.analysis_job_diagnostics (job_id, diagnostic)
       VALUES ($1, $2::jsonb)
       ON CONFLICT (job_id) DO UPDATE SET diagnostic = EXCLUDED.diagnostic`,
      [params.jobId, JSON.stringify(diagnostic)],
    );
    await client.query(
      `INSERT INTO public.analysis_job_events (job_id, stage, level, code, message, data)
       VALUES ($1, $2, 'error', $3, $4, $5::jsonb)`,
      [
        params.jobId,
        diagnostic.stage,
        diagnostic.failure_code,
        params.safeMessage,
        JSON.stringify({ code: diagnostic.failure_code, retriable: params.isRetriable }),
      ],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function recordJobFailure(
  pool: pg.Pool,
  params: RecordJobFailureParams,
): Promise<JobDiagnosticV1> {
  let diagnostic: JobDiagnosticV1;
  try {
    const rawMsg = params.rawError instanceof Error ? params.rawError.message : String(params.rawError ?? "");
    const rawStack = params.rawError instanceof Error ? params.rawError.stack : undefined;
    diagnostic = buildSanitizedDiagnostic({
      failureCode: params.failureCode,
      stage: params.stage,
      errorClass: params.errorClass,
      retriable: params.isRetriable,
      attempt: params.attempt,
      workerId: params.workerId,
      extractorVersion: params.extractorVersion,
      rawMessage: rawMsg,
      rawStack,
      workDir: params.workDir,
      counts: params.counts,
      timingsMs: params.timingsMs,
    });
  } catch {
    diagnostic = buildFallbackDiagnostic(params);
  }
  await persistFailureTx(pool, params, diagnostic);
  return diagnostic;
}
