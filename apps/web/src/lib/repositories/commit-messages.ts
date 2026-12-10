import "server-only";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { getVerifiedUser } from "@/lib/supabase/server";
import { getDecryptedGitHubToken } from "@/lib/github/connection-store";
import { githubGetJson } from "@/lib/github/client";
import { normalizeCommitSubject } from "./commit-format";

interface GitHubSingleCommitPayload {
  readonly sha?: string;
  readonly commit?: {
    readonly message?: string;
    readonly author?: { readonly name?: string; readonly date?: string };
  };
  readonly parents?: ReadonlyArray<{ readonly sha?: string }>;
}

export interface CommitBackfillTarget {
  readonly repositoryId: string;
  readonly owner: string;
  readonly name: string;
  readonly sha: string;
  readonly branch?: string;
}

async function backfillMissingCommits(targets: readonly CommitBackfillTarget[]): Promise<Map<string, string>> {
  const resolved = new Map<string, string>();
  if (targets.length === 0) return resolved;

  const { user } = await getVerifiedUser();
  if (!user) return resolved;
  const active = await getDecryptedGitHubToken(user.id);
  if (!active) return resolved;

  const batch = targets.slice(0, 6);
  const rowsToUpsert: Array<Record<string, unknown>> = [];

  await Promise.all(
    batch.map(async (t) => {
      try {
        const data = await githubGetJson<GitHubSingleCommitPayload>(
          user.id,
          active.token,
          `/repos/${t.owner}/${t.name}/commits/${t.sha}`,
          false,
        );
        const subject = normalizeCommitSubject(data.commit?.message);
        if (!subject) return;
        resolved.set(`${t.repositoryId}:${t.sha}`, subject);
        rowsToUpsert.push({
          repository_id: t.repositoryId,
          sha: t.sha,
          branch_hint: t.branch ?? null,
          message_first_line: subject,
          author_name: data.commit?.author?.name ?? null,
          authored_at: data.commit?.author?.date ?? null,
          parents: (data.parents ?? []).map((p) => p.sha).filter(Boolean),
        });
      } catch {
        /* ignore transient GitHub errors; UI falls back to SHA */
      }
    }),
  );

  if (rowsToUpsert.length > 0) {
    try {
      const admin = createServiceSupabaseClient();
      await admin.from("repository_commits").upsert(rowsToUpsert, { onConflict: "repository_id,sha" });
    } catch {
      /* non-fatal cache write */
    }
  }
  return resolved;
}

/**
 * Fetches cached commit first-line messages for a single repository's SHAs,
 * lazily backfilling any missing SHAs from GitHub into `repository_commits`.
 */
export async function getCommitMessagesForRepo(
  repositoryId: string,
  shas: readonly string[],
  repoMeta?: { readonly owner: string; readonly name: string; readonly branch?: string },
): Promise<Readonly<Record<string, string>>> {
  const unique = [...new Set(shas.filter(Boolean))];
  if (unique.length === 0) return {};

  const admin = createServiceSupabaseClient();
  const { data } = await admin
    .from("repository_commits")
    .select("sha, message_first_line")
    .eq("repository_id", repositoryId)
    .in("sha", unique);

  const map: Record<string, string> = {};
  for (const row of data ?? []) {
    const subject = normalizeCommitSubject(row.message_first_line as string | null);
    if (subject) map[String(row.sha)] = subject;
  }

  if (repoMeta?.owner && repoMeta?.name) {
    const missing = unique.filter((sha) => !map[sha]);
    if (missing.length > 0) {
      const filled = await backfillMissingCommits(
        missing.map((sha) => ({ repositoryId, owner: repoMeta.owner, name: repoMeta.name, sha, branch: repoMeta.branch })),
      );
      for (const sha of missing) {
        const subject = filled.get(`${repositoryId}:${sha}`);
        if (subject) map[sha] = subject;
      }
    }
  }
  return map;
}

/**
 * Batch-fetches cached commit messages across multiple repositories,
 * with optional lazy backfill for missing SHAs.
 */
export async function getCommitMessagesBatch(
  targets: readonly CommitBackfillTarget[],
): Promise<Readonly<Record<string, string>>> {
  if (targets.length === 0) return {};
  const repoIds = [...new Set(targets.map((t) => t.repositoryId))];
  const shas = [...new Set(targets.map((t) => t.sha).filter(Boolean))];
  if (shas.length === 0) return {};

  const admin = createServiceSupabaseClient();
  const { data } = await admin
    .from("repository_commits")
    .select("repository_id, sha, message_first_line")
    .in("repository_id", repoIds)
    .in("sha", shas);

  const map: Record<string, string> = {};
  for (const row of data ?? []) {
    const subject = normalizeCommitSubject(row.message_first_line as string | null);
    if (subject) map[`${String(row.repository_id)}:${String(row.sha)}`] = subject;
  }

  const missing = targets.filter((t) => t.sha && t.owner && t.name && !map[`${t.repositoryId}:${t.sha}`]);
  if (missing.length > 0) {
    const filled = await backfillMissingCommits(missing);
    for (const [key, subject] of filled.entries()) {
      map[key] = subject;
    }
  }
  return map;
}
