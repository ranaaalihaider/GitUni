import { redirect } from "next/navigation";

export default async function AnalysisWikiRedirectPage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  redirect(`/analyses/${id}/diagrams`);
}
