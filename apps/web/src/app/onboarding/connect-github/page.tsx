import Link from "next/link";
import { redirect } from "next/navigation";
import { Github, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Card } from "@/components/ui/Primitives";
import { getAuthenticatedProfile } from "@/features/profile/queries";

function ScopeNotice() {
  return (
    <div className="rounded bg-surface border border-outline-variant p-4 space-y-2 text-body-sm text-on-surface-variant">
      <p className="flex items-center gap-2 font-label text-label-md text-on-surface">
        <ShieldCheck className="w-4 h-4 text-primary" aria-hidden="true" />
        Least-privilege GitHub OAuth
      </p>
      <p>
        Default access requests public read-only metadata (read:user). Private repositories
        require a separate explicit opt-in consent step, and GitUni never collects GitHub
        passwords or stores source code at rest.
      </p>
    </div>
  );
}

export default async function OnboardingConnectGitHubPage() {
  const ctx = await getAuthenticatedProfile();
  if (!ctx) redirect("/login");
  if (!ctx.profile.onboarding_completed) redirect("/onboarding/category");

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <header className="h-16 bg-surface-container-lowest border-b border-outline-variant">
        <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between">
          <BrandLogo href="/repositories" />
          <span className="font-mono text-mono-sm text-on-surface-variant">Step 2 of 2</span>
        </div>
      </header>
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <Card className="max-w-xl w-full p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-11 h-11 rounded-md bg-inverse-surface text-inverse-on-surface flex items-center justify-center">
              <Github className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="font-headline text-headline-md text-on-surface">
              Connect your GitHub account
            </h1>
            <p className="font-body text-body-md text-on-surface-variant">
              Connecting GitHub allows GitUni to list your Next.js + TypeScript repositories and
              analyze public or explicitly authorized private commits.
            </p>
          </div>
          <ScopeNotice />
          <div className="flex flex-col sm:flex-row gap-3">
            <form method="POST" action="/api/github/connect/start" className="flex-1">
              <input type="hidden" name="mode" value="public" />
              <input type="hidden" name="next" value="/repositories" />
              <button type="submit" className="w-full h-10 inline-flex items-center justify-center gap-2 px-4 rounded bg-inverse-surface text-inverse-on-surface font-label text-label-lg hover:opacity-90">
                <Github className="w-4 h-4" aria-hidden="true" />
                Connect GitHub Account
              </button>
            </form>
            <Link href="/repositories" className="h-10 inline-flex items-center justify-center px-4 rounded border border-outline-variant bg-surface-container-lowest font-label text-label-lg text-on-surface hover:bg-surface-container">
              Skip for now
            </Link>
          </div>
        </Card>
      </main>
    </div>
  );
}
