import Link from "next/link";
import { getVerifiedUser } from "@/lib/supabase/server";
import { AuthShell } from "@/features/auth/AuthShell";
import { ResetPasswordForm } from "@/features/auth/PasswordRecoveryForms";

export default async function ResetPasswordPage() {
  const { user } = await getVerifiedUser();

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Updating your password automatically signs out all other active sessions."
    >
      <ResetPasswordForm hasActiveSession={Boolean(user)} />
      {!user ? (
        <div className="text-center">
          <Link href="/forgot-password" className="font-label text-label-lg text-secondary hover:underline">
            Request a new recovery link
          </Link>
        </div>
      ) : null}
    </AuthShell>
  );
}
