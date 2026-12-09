import { AuthShell } from "@/features/auth/AuthShell";
import { GitHubOAuthButton } from "@/features/auth/GitHubOAuthButton";
import { LoginForm } from "@/features/auth/LoginForm";
import { sanitizeSafeRedirectPath } from "@/lib/validation/auth";

export interface LoginPageProps {
  readonly searchParams: Promise<{
    readonly next?: string;
    readonly error?: string;
    readonly signedOut?: string;
    readonly reason?: string;
  }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const nextPath = sanitizeSafeRedirectPath(params.next);

  return (
    <AuthShell
      title="Welcome back to GitUni"
      subtitle="Sign in to analyze your Next.js and TypeScript repositories and explore architectural dependency graphs."
      activeTab="login"
    >
      <GitHubOAuthButton nextPath={nextPath} />
      <div className="relative flex items-center py-1">
        <div className="flex-1 border-t border-outline-variant" />
        <span className="px-3 font-label text-label-md text-on-surface-variant">
          or sign in with email
        </span>
        <div className="flex-1 border-t border-outline-variant" />
      </div>
      <LoginForm
        nextPath={nextPath}
        bannerError={params.error}
        signedOut={params.signedOut === "1"}
        sessionExpired={params.reason === "expired"}
      />
    </AuthShell>
  );
}
