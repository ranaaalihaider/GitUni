import "server-only";

interface RangeQueryResult<T> {
  readonly data: T[] | null;
}

/**
 * Fetches all rows from a PostgREST table query beyond Supabase's default 1,000-row cap
 * using deterministic `.range(from, to)` pages (up to `maxRows` safety ceiling).
 */
export async function fetchAllPaged<T>(
  fetchPage: (from: number, to: number) => PromiseLike<RangeQueryResult<T>>,
  pageSize = 1000,
  maxRows = 50_000
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < maxRows; from += pageSize) {
    const res = await fetchPage(from, from + pageSize - 1);
    const batch = res.data ?? [];
    out.push(...batch);
    if (batch.length < pageSize) break;
  }
  return out;
}
