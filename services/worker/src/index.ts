import crypto from "node:crypto";
import dns from "node:dns";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";

dns.setDefaultResultOrder("ipv4first");
import { retrieveCommitArchive, RetrievalError, sweepStaleWorkDirs } from "./retrieval/archive.ts";
import { analyzeLocalDirectory, StaticAnalysisError } from "./analysis/run-static-analysis.ts";
import { GraphIntegrityError } from "./graph/validate-and-export.ts";
import { saveSnapshotAtomic } from "./persist/save-snapshot.ts";
import { recordJobFailure } from "./diagnostics/record-failure.ts";
import { redactDiagnosticText } from "./diagnostics/redact.ts";
import { dispatchRepoNotificationIfTriggered } from "./notifications/dispatch.ts";

dotenv.config({ path: path.resolve("../../.env.local") });
dotenv.config({ path: path.resolve(".env.local") });

const WORKER_ID = `worker-${os.hostname()}-${process.pid}`;
const HEARTBEAT_MS = 30_000;
const POLL_MS = 3_000;

interface ClaimedJobRow {
  readonly id: string;
  readonly repository_id: string;
  readonly user_id: string;
  readonly commit_sha: string;
  readonly branch: string;
  readonly attempt?: number;
  readonly extractor_version?: string;
}

function decryptGitHubToken(row: { readonly access_token_enc: Buffer; readonly token_iv: Buffer; readonly token_auth_tag: Buffer }): string {
  const rawKey = process.env.GITHUB_TOKEN_ENC_KEY;
  if (!rawKey) throw new Error("Missing GITHUB_TOKEN_ENC_KEY");
  const decipher = crypto.createDecipheriv("aes-256-gcm", Buffer.from(rawKey, "base64"), row.token_iv);
  decipher.setAuthTag(row.token_auth_tag);
  return Buffer.concat([decipher.update(row.access_token_enc), decipher.final()]).toString("utf8");
}

async function logJobEvent(pool: pg.Pool, jobId: string, stage: string, message: string): Promise<void> {
  await pool.query(`INSERT INTO public.analysis_job_events (job_id, stage, level, message) VALUES ($1, $2, 'info', $3)`, [jobId, stage, message]);
}

async function loadJobMeta(pool: pg.Pool, job: ClaimedJobRow) {
  const { rows: repoRows } = await pool.query("SELECT owner_login, name, is_private FROM public.repositories WHERE id = $1", [job.repository_id]);
  const { rows: connRows } = await pool.query(`SELECT access_token_enc, token_iv, token_auth_tag FROM public.github_connections WHERE user_id = $1 AND status = 'active'`, [job.user_id]);
  const { rows: commitRows } = await pool.query("SELECT message_first_line FROM public.repository_commits WHERE repository_id = $1 AND sha = $2 LIMIT 1", [job.repository_id, job.commit_sha]);
  if (!repoRows[0] || !connRows[0]) throw new RetrievalError("GITHUB_AUTH_REVOKED", "Active GitHub connection not found.", true);
  return {
    owner: String(repoRows[0].owner_login),
    name: String(repoRows[0].name),
    isPrivate: Boolean(repoRows[0].is_private),
    commitMessageFirstLine: commitRows[0]?.message_first_line ? String(commitRows[0].message_first_line) : null,
    token: decryptGitHubToken(connRows[0]),
  };
}

async function runStages(pool: pg.Pool, job: ClaimedJobRow, state: { stage: string; progress: number }): Promise<string> {
  const startedAt = Date.now();
  const meta = await loadJobMeta(pool, job);
  const retrieved = await retrieveCommitArchive({ jobId: job.id, owner: meta.owner, name: meta.name, token: meta.token, commitSha: job.commit_sha });
  const retrievingMs = Date.now() - startedAt;
  await logJobEvent(pool, job.id, "retrieving", `Retrieved ${retrieved.extractedCount} files (${retrieved.skippedCount} excluded).`);

  state.stage = "analyzing";
  state.progress = 45;
  await pool.query("SELECT public.heartbeat_job($1, $2, $3, $4)", [job.id, WORKER_ID, state.stage, state.progress]);
  const analysis = analyzeLocalDirectory(retrieved.workDir);

  state.stage = "persisting";
  state.progress = 85;
  await pool.query("SELECT public.heartbeat_job($1, $2, $3, $4)", [job.id, WORKER_ID, state.stage, state.progress]);
  const snapshotId = await saveSnapshotAtomic(pool, { jobId: job.id, repositoryId: job.repository_id, userId: job.user_id, commitSha: job.commit_sha, branch: job.branch, commitMessageFirstLine: meta.commitMessageFirstLine, isPrivate: meta.isPrivate, retrievingMs, totalStartMs: startedAt }, analysis);
  await dispatchRepoNotificationIfTriggered(pool, {
    repositoryId: job.repository_id,
    repositoryFullName: `${meta.owner}/${meta.name}`,
    userId: job.user_id,
    snapshotId,
    branch: job.branch,
    commitSha: job.commit_sha,
    commitMessage: meta.commitMessageFirstLine,
    analysis,
  }).catch((err) => {
    console.error(`[gituni-worker] notification dispatch skipped/error:`, err instanceof Error ? err.message.slice(0, 120) : "unknown");
  });
  return retrieved.workDir;
}

export async function processClaimedJob(pool: pg.Pool, job: ClaimedJobRow): Promise<void> {
  let workDir: string | null = null;
  const state = { stage: "retrieving", progress: 10 };
  const timer = setInterval(() => {
    void pool.query("SELECT public.heartbeat_job($1, $2, $3, $4)", [job.id, WORKER_ID, state.stage, state.progress]).catch(() => {});
  }, HEARTBEAT_MS);
  try {
    console.log(`[gituni-worker] claimed job ${job.id} (${job.branch}@${job.commit_sha.slice(0, 7)})`);
    workDir = await runStages(pool, job, state);
    console.log(`[gituni-worker] completed job ${job.id}`);
  } catch (err) {
    const safeLog = redactDiagnosticText(err instanceof Error ? err.message : String(err)).text.slice(0, 240);
    console.error(`[gituni-worker] failed job ${job.id}:`, safeLog);
    const errorClass =
      err instanceof RetrievalError ? "RetrievalError"
        : err instanceof StaticAnalysisError ? "StaticAnalysisError"
        : err instanceof GraphIntegrityError ? "GraphIntegrityError"
        : state.stage === "persisting" ? "PersistError"
        : "UnknownError";
    const mapped =
      err instanceof RetrievalError || err instanceof StaticAnalysisError || err instanceof GraphIntegrityError
        ? err
        : { code: "ANALYSIS_FAILED", message: "Repository analysis failed safely.", isRetriable: true };
    await recordJobFailure(pool, {
      jobId: job.id,
      stage: state.stage,
      attempt: job.attempt ?? 1,
      workerId: WORKER_ID,
      extractorVersion: job.extractor_version,
      workDir: workDir ?? undefined,
      failureCode: mapped.code,
      safeMessage: mapped.message,
      isRetriable: mapped.isRetriable,
      errorClass,
      rawError: err,
    }).catch(() => {});
  } finally {
    clearInterval(timer);
    if (workDir) await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function runWorkerLoop() {
  const dbUrl = process.env.SUPABASE_DB_URL;
  if (!dbUrl) { console.error("Missing SUPABASE_DB_URL for worker."); process.exit(1); }
  const pool = new pg.Pool({
    connectionString: dbUrl,
    ssl: { rejectUnauthorized: false },
    keepAlive: true,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 20_000,
    query_timeout: 60_000,
  });
  pool.on("error", (err) => {
    console.warn("[gituni-worker] idle pool socket reset:", err.message);
  });
  await sweepStaleWorkDirs();
  await pool.query("SELECT public.reap_stale_jobs(120)").catch(() => {});
  console.log(`[gituni-worker] ${WORKER_ID} listening for analysis jobs...`);

  let cycle = 0;
  while (true) {
    cycle += 1;
    try {
      if (cycle % 20 === 0) {
        await pool.query("SELECT public.reap_stale_jobs(120)").catch(() => {});
        await sweepStaleWorkDirs().catch(() => {});
      }
      const claimed = await pool.query("SELECT * FROM public.claim_next_job($1)", [WORKER_ID]);
      if (claimed.rows[0]) await processClaimedJob(pool, claimed.rows[0]);
      else await new Promise((r) => setTimeout(r, POLL_MS));
    } catch (err) {
      console.warn("[gituni-worker] poll error (retrying):", err instanceof Error ? err.message : err);
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
  }
}

if (process.argv[1]?.endsWith("index.ts")) void runWorkerLoop();
