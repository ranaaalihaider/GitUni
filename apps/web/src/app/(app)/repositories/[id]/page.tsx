import { notFound } from "next/navigation";
import { getRepositoryDetail } from "@/features/repositories/queries";
import { RepositoryDetailWorkspace } from "@/features/repositories/RepositoryDetailWorkspace";

export const dynamic = "force-dynamic";

export interface RepositoryDetailPageProps {
  readonly params: Promise<{ readonly id: string }>;
}

export default async function RepositoryDetailPage({ params }: RepositoryDetailPageProps) {
  const { id } = await params;
  const detail = await getRepositoryDetail(id);
  if (!detail) notFound();

  return (
    <RepositoryDetailWorkspace
      repository={detail.repository}
      initialJobs={detail.jobs}
      comparisons={detail.comparisons}
      qualityByJobId={detail.qualityByJobId}
      commitMessagesBySha={detail.commitMessagesBySha}
    />
  );
}
