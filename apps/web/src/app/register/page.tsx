import { AuthShell } from "@/features/auth/AuthShell";
import { GitHubOAuthButton } from "@/features/auth/GitHubOAuthButton";
import { RegisterForm } from "@/features/auth/RegisterForm";

export default function RegisterPage() {
  return (
    <AuthShell
      title="Create your GitUni account"
      subtitle="Choose Student, Developer, or Recruiter. All categories receive full repository analysis features."
      activeTab="register"
    >
      <GitHubOAuthButton nextPath="/onboarding/category" label="Sign up with GitHub" />
      <div className="relative flex items-center py-1">
        <div className="flex-1 border-t border-outline-variant" />
        <span className="px-3 font-label text-label-md text-on-surface-variant">
          or register with email
        </span>
        <div className="flex-1 border-t border-outline-variant" />
      </div>
      <RegisterForm />
    </AuthShell>
  );
}
