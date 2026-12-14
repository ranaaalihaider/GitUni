import crypto from "node:crypto";

const MIN_CLONE_LINES = 10;

export interface DuplicationResult {
  readonly perFileRatio: ReadonlyMap<string, number>;
  readonly repoRatio: number;
}

function normalizeCodeLine(line: string): string {
  return line
    .replace(/^\s*\/\/.*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function computeDuplicationRatios(
  files: ReadonlyArray<{ readonly path: string; readonly sourceText: string }>
): DuplicationResult {
  const windowHits = new Map<string, Array<{ readonly path: string; readonly start: number }>>();
  const lineCounts = new Map<string, number>();

  for (const file of files) {
    const rawLines = file.sourceText.split(/\r?\n/);
    if (rawLines.at(-1) === "") rawLines.pop();
    lineCounts.set(file.path, rawLines.length);
    const norm = rawLines.map(normalizeCodeLine);
    if (norm.length < MIN_CLONE_LINES) continue;

    for (let i = 0; i <= norm.length - MIN_CLONE_LINES; i += 1) {
      const slice = norm.slice(i, i + MIN_CLONE_LINES);
      const nonEmpty = slice.filter((l) => l.length > 0);
      if (nonEmpty.length < 7) continue;
      const joined = slice.join("\n");
      if (joined.length < 180) continue;
      const hash = crypto.createHash("sha1").update(joined).digest("hex");
      const list = windowHits.get(hash) ?? [];
      list.push({ path: file.path, start: i });
      windowHits.set(hash, list);
    }
  }

  const dupLinesByFile = new Map<string, Set<number>>();
  for (const occurrences of windowHits.values()) {
    if (occurrences.length < 2) continue;
    for (const occ of occurrences) {
      let set = dupLinesByFile.get(occ.path);
      if (!set) {
        set = new Set<number>();
        dupLinesByFile.set(occ.path, set);
      }
      for (let k = 0; k < MIN_CLONE_LINES; k += 1) set.add(occ.start + k);
    }
  }

  const perFileRatio = new Map<string, number>();
  let totalLines = 0;
  let totalDup = 0;
  for (const [filePath, count] of lineCounts.entries()) {
    const dup = dupLinesByFile.get(filePath)?.size ?? 0;
    totalLines += count;
    totalDup += dup;
    perFileRatio.set(filePath, count > 0 ? Number((dup / count).toFixed(4)) : 0);
  }
  return {
    perFileRatio,
    repoRatio: totalLines > 0 ? Number((totalDup / totalLines).toFixed(4)) : 0,
  };
}
