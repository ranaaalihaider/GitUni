import Link from "next/link";
import { ErrorState } from "@/components/shell/PageState";
import { signOutAction } from "@/features/auth/actions";

export default function VerifyEmailPage() {
  return (
    <ErrorState
      title="Verify your email address"
      description="We sent a verification link to your registered email address. Confirm your email before accessing repositories or profile settings."
    >
      <Link
        href="/login"
        className="inline-flex items-center justify-center h-10 px-4 rounded bg-primary text-on-primary font-label text-label-lg hover:opacity-90"
      >
        Continue to sign in
      </Link>
      <form action={signOutAction.bind(null, "local")}>
        <button
          type="submit"
          className="h-10 px-4 rounded border border-outline-variant bg-surface-container-lowest font-label text-label-lg text-on-surface hover:bg-surface-container"
        >
          Sign out
        </button>
      </form>
    </ErrorState>
  );
}
