import type pg from "pg";

export interface BatchInsertSpec<T> {
  readonly table: string;
  readonly columns: readonly string[];
  readonly jsonbColumns?: ReadonlySet<string>;
  readonly rows: readonly T[];
  readonly toValues: (row: T) => readonly unknown[];
}

export async function batchInsert<T>(client: pg.PoolClient, spec: BatchInsertSpec<T>): Promise<void> {
  if (spec.rows.length === 0) return;
  const colCount = spec.columns.length;
  const maxRowsPerBatch = Math.max(1, Math.min(800, Math.floor(32_000 / colCount)));
  const colList = spec.columns.join(", ");

  for (let offset = 0; offset < spec.rows.length; offset += maxRowsPerBatch) {
    const chunk = spec.rows.slice(offset, offset + maxRowsPerBatch);
    const params: unknown[] = [];
    const tuples: string[] = [];

    for (const row of chunk) {
      const vals = spec.toValues(row);
      const placeholders: string[] = [];
      for (let c = 0; c < colCount; c += 1) {
        params.push(vals[c]);
        const colName = spec.columns[c]!;
        const cast = spec.jsonbColumns?.has(colName) ? "::jsonb" : "";
        placeholders.push(`$${params.length}${cast}`);
      }
      tuples.push(`(${placeholders.join(",")})`);
    }

    await client.query(`INSERT INTO ${spec.table} (${colList}) VALUES ${tuples.join(",")}`, params);
  }
}
