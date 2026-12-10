import { notFound } from "next/navigation";
import { SecretsWorkspace } from "@/features/analysis/SecretsWorkspace";
import { getSnapshotFindings, getSnapshotHeaderContext } from "@/features/analysis/queries";

export default async function AnalysisSecretsPage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  const ctx = await getSnapshotHeaderContext(id);
  if (!ctx) notFound();

  const allFindings = await getSnapshotFindings(ctx.snapshot.id);
  const secrets = allFindings.filter((f) => f.category === "security_secret");
  return <SecretsWorkspace snapshotId={ctx.snapshot.id} secrets={secrets} />;
}
