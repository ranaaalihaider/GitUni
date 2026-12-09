import Link from "next/link";
import { AuthShell } from "@/features/auth/AuthShell";
import { ForgotPasswordForm } from "@/features/auth/PasswordRecoveryForms";

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your registered email address and we will send a single-use recovery link."
    >
      <ForgotPasswordForm />
      <p className="text-body-sm text-on-surface-variant text-center">
        Remembered your credentials?{" "}
        <Link href="/login" className="text-secondary hover:underline font-label">
          Return to sign in
        </Link>
      </p>
    </AuthShell>
  );
}
