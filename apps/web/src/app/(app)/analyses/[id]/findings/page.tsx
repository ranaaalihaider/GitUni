import { notFound } from "next/navigation";
import { FindingsWorkspace } from "@/features/analysis/FindingsWorkspace";
import { getSnapshotFindings, getSnapshotHeaderContext } from "@/features/analysis/queries";

export default async function AnalysisFindingsPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<{ readonly category?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await getSnapshotHeaderContext(id);
  if (!ctx) notFound();

  const findings = await getSnapshotFindings(ctx.snapshot.id);
  return <FindingsWorkspace snapshotId={ctx.snapshot.id} findings={findings} initialCategory={sp.category ?? "all"} />;
}
