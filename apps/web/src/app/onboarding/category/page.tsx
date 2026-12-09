import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Card } from "@/components/ui/Primitives";
import {
  getAuthenticatedProfile,
  listUniversities,
} from "@/features/profile/queries";
import { OnboardingCategoryForm } from "@/features/profile/OnboardingCategoryForm";

export default async function OnboardingCategoryPage() {
  const ctx = await getAuthenticatedProfile();
  if (!ctx) redirect("/login");
  if (ctx.profile.onboarding_completed) redirect("/onboarding/connect-github");

  const universities = await listUniversities();

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <header className="h-16 bg-surface-container-lowest border-b border-outline-variant">
        <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between">
          <BrandLogo href="/" />
          <span className="font-mono text-mono-sm text-on-surface-variant">Step 1 of 2</span>
        </div>
      </header>
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <Card className="max-w-xl w-full p-6 sm:p-8 space-y-5">
          <div className="space-y-1">
            <h1 className="font-headline text-headline-md text-on-surface">
              Complete your profile
            </h1>
            <p className="font-body text-body-md text-on-surface-variant">
              Pick your unique handle and profile category. Every category has full access to
              repository static analysis, dependency graphs, and architecture diagrams.
            </p>
          </div>
          <OnboardingCategoryForm profile={ctx.profile} universities={universities} />
        </Card>
      </main>
    </div>
  );
}
