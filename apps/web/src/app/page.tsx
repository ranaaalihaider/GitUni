import { getVerifiedUser } from "@/lib/supabase/server";
import { PublicNavbar } from "@/components/shell/PublicNavbar";
import { HeroSection } from "@/features/landing/HeroSection";
import { PipelineAndDiagramsSection } from "@/features/landing/PipelineAndDiagramsSection";
import { AuthenticityReferenceSection } from "@/features/landing/AuthenticityReferenceSection";
import {
  HealthTiersSection,
  LandingFooter,
} from "@/features/landing/HealthTiersSection";

export default async function HomePage() {
  const { supabase, user } = await getVerifiedUser();
  const isAuthenticated = Boolean(user);
  const isAdmin = isAuthenticated ? (await supabase.rpc("is_admin")).data === true : false;

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <PublicNavbar isAuthenticated={isAuthenticated} isAdmin={isAdmin} />
      <main className="flex-1">
        <HeroSection isAuthenticated={isAuthenticated} />
        <PipelineAndDiagramsSection />
        <HealthTiersSection />
        <AuthenticityReferenceSection />
      </main>
      <LandingFooter />
    </div>
  );
}
