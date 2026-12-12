import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { Readable } from "node:stream";
import tar from "tar-stream";
import {
  evaluateTarEntry,
  MAX_ARCHIVE_BYTES,
  MAX_EXTRACTED_BYTES,
  resolveSafeDestPath,
} from "./safety.ts";

export interface RetrievalResult {
  readonly workDir: string;
  readonly extractedCount: number;
  readonly skippedCount: number;
  readonly extractedBytes: number;
  readonly skippedLargeFiles: readonly string[];
}

export class RetrievalError extends Error {
  readonly code: string;
  readonly isRetriable: boolean;

  constructor(code: string, message: string, isRetriable: boolean) {
    super(message);
    this.code = code;
    this.isRetriable = isRetriable;
  }
}

export function getWorkerTmpRoot(): string {
  return path.join(os.tmpdir(), "gituni-worker");
}

export async function sweepStaleWorkDirs(maxAgeMs = 2 * 60 * 60 * 1000): Promise<number> {
  const root = getWorkerTmpRoot();
  if (!fs.existsSync(root)) return 0;
  const entries = await fsp.readdir(root, { withFileTypes: true });
  let removed = 0;
  const now = Date.now();
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const full = path.join(root, entry.name);
    const stat = await fsp.stat(full).catch(() => null);
    if (stat && now - stat.mtimeMs > maxAgeMs) {
      await fsp.rm(full, { recursive: true, force: true }).catch(() => {});
      removed += 1;
    }
  }
  return removed;
}

async function fetchTarballWithoutAuthLeak(
  owner: string,
  name: string,
  commitSha: string,
  token?: string | null
): Promise<Response> {
  const initialUrl = `https://api.github.com/repos/${owner}/${name}/tarball/${commitSha}`;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "GitUni-Static-Analyzer",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(initialUrl, {
    method: "GET",
    redirect: "manual",
    headers,
    signal: AbortSignal.timeout(30_000),
  });

  if (res.status === 301 || res.status === 302 || res.status === 307) {
    const location = res.headers.get("location");
    if (!location || !location.startsWith("https://")) {
      throw new RetrievalError("ARCHIVE_UNSAFE", "Invalid redirect target from GitHub.", false);
    }
    // RL-GH-09: Never forward Authorization header on codeload.github.com redirect
    const finalRes = await fetch(location, {
      method: "GET",
      signal: AbortSignal.timeout(120_000),
    });
    if (!finalRes.ok) {
      throw new RetrievalError("GITHUB_UNAVAILABLE", "Could not download repository archive.", true);
    }
    return finalRes;
  }

  if (res.status === 401) {
    throw new RetrievalError("GITHUB_AUTH_REVOKED", "GitHub authorization was revoked.", true);
  }
  if (res.status === 403 || res.status === 429) {
    throw new RetrievalError("GITHUB_RATE_LIMITED", "GitHub rate limit hit during download.", true);
  }
  if (!res.ok) {
    throw new RetrievalError("GITHUB_UNAVAILABLE", `GitHub tarball request failed (${res.status}).`, res.status >= 500);
  }
  return res;
}

export async function retrieveCommitArchive(params: {
  readonly jobId: string;
  readonly owner: string;
  readonly name: string;
  readonly commitSha: string;
  readonly token?: string | null;
}): Promise<RetrievalResult> {
  const workDir = path.join(getWorkerTmpRoot(), params.jobId);
  await fsp.mkdir(workDir, { recursive: true });

  const response = await fetchTarballWithoutAuthLeak(
    params.owner,
    params.name,
    params.commitSha,
    params.token
  );
  if (!response.body) {
    throw new RetrievalError("GITHUB_UNAVAILABLE", "Empty tarball response body.", true);
  }

  return extractTarballStream(workDir, response.body);
}

interface ExtractCounters {
  archiveBytes: number;
  extractedBytes: number;
  extractedCount: number;
  skippedCount: number;
  readonly skippedLargeFiles: string[];
}

interface TarEntryStream {
  resume(): unknown;
  once(event: string, listener: () => void): unknown;
  pipe<T extends NodeJS.WritableStream>(dest: T): T;
}

function handleTarEntry(
  workDir: string,
  counters: ExtractCounters,
  entry: { readonly header: tar.Header; readonly stream: TarEntryStream; readonly next: (err?: Error) => void }
) {
  const decision = evaluateTarEntry({ rawName: entry.header.name, type: entry.header.type ?? "unknown", size: entry.header.size ?? 0 });
  if (!decision.extract || !decision.relativePath) {
    counters.skippedCount += 1;
    if (decision.skipReason === "file_too_large" && decision.relativePath) counters.skippedLargeFiles.push(decision.relativePath);
    entry.stream.resume();
    entry.stream.once("end", () => entry.next());
    return;
  }
  const dest = resolveSafeDestPath(workDir, decision.relativePath);
  if (!dest) {
    counters.skippedCount += 1;
    entry.stream.resume();
    entry.stream.once("end", () => entry.next());
    return;
  }
  counters.extractedBytes += entry.header.size ?? 0;
  if (counters.extractedBytes > MAX_EXTRACTED_BYTES) {
    entry.next(new RetrievalError("ARCHIVE_TOO_LARGE", "Extracted source exceeds 100 MB limit.", false));
    return;
  }
  fsp.mkdir(path.dirname(dest), { recursive: true })
    .then(() => {
      const ws = fs.createWriteStream(dest);
      entry.stream.pipe(ws);
      ws.once("finish", () => { counters.extractedCount += 1; entry.next(); });
      ws.once("error", (err) => entry.next(err));
    })
    .catch((err) => entry.next(err as Error));
}

async function extractTarballStream(workDir: string, webBody: ReadableStream<Uint8Array>): Promise<RetrievalResult> {
  const counters: ExtractCounters = { archiveBytes: 0, extractedBytes: 0, extractedCount: 0, skippedCount: 0, skippedLargeFiles: [] };
  const extract = tar.extract();
  const gunzip = zlib.createGunzip();
  const nodeStream = Readable.fromWeb(webBody as never);

  nodeStream.on("data", (chunk: Buffer) => {
    counters.archiveBytes += chunk.length;
    if (counters.archiveBytes > MAX_ARCHIVE_BYTES) {
      nodeStream.destroy(new RetrievalError("ARCHIVE_TOO_LARGE", "Archive exceeds 150 MB limit.", false));
    }
  });
  extract.on("entry", (header, stream, next) => handleTarEntry(workDir, counters, { header, stream, next }));

  await new Promise<void>((resolve, reject) => {
    extract.once("finish", resolve);
    extract.once("error", reject);
    gunzip.once("error", reject);
    nodeStream.once("error", reject);
    nodeStream.pipe(gunzip).pipe(extract);
  });
  return { workDir, ...counters };
}
