import { ErrorState } from "@/components/shell/PageState";
import { signOutAction } from "@/features/auth/actions";

export default function AccountDisabledPage() {
  return (
    <ErrorState
      title="Account disabled"
      description="This GitUni account is currently disabled and cannot access protected workspaces or repository analyses. Contact your administrator if you believe this is an error."
    >
      <form action={signOutAction.bind(null, "global")}>
        <button
          type="submit"
          className="h-10 px-4 rounded bg-inverse-surface text-inverse-on-surface font-label text-label-lg hover:opacity-90"
        >
          Sign out
        </button>
      </form>
    </ErrorState>
  );
}
