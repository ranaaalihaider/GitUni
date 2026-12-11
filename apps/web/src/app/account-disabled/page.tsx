import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Card } from "@/components/ui/Primitives";
import { getVerifiedUser } from "@/lib/supabase/server";
import { getDisableReasonByUserId, type AccountDisableDetails } from "@/lib/auth/disable-reason";
import { signOutAction } from "@/features/auth/actions";

export const dynamic = "force-dynamic";

function DisableReasonBox({ details }: { readonly details: AccountDisableDetails }) {
  return (
    <div className="rounded-lg border border-error/30 bg-error-container/45 p-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-mono uppercase tracking-wider text-on-error-container/80">Category</span>
        <span className="font-mono font-bold px-2 py-0.5 rounded bg-surface-container-lowest text-on-error-container border border-error/30">
          {details.reasonLabel}
        </span>
      </div>
      {details.reasonText ? (
        <div className="p-3 rounded-md bg-surface-container-lowest border border-outline-variant text-sm text-on-surface leading-relaxed">
          <span className="block font-mono text-[10px] uppercase tracking-wider text-on-surface-variant mb-1">
            Reason provided by administrator
          </span>
          {details.reasonText}
        </div>
      ) : null}
      {details.disabledAt ? (
        <p className="font-mono text-[11px] text-on-error-container/80">
          Disabled on: {details.disabledAt.slice(0, 19).replace("T", " ")} UTC
        </p>
      ) : null}
    </div>
  );
}

export default async function AccountDisabledPage() {
  const { user } = await getVerifiedUser();
  const details = user ? await getDisableReasonByUserId(user.id).catch(() => null) : null;

  return (
    <div className="min-h-screen bg-app-canvas flex items-center justify-center p-4">
      <Card className="w-full max-w-lg p-6 sm:p-8 space-y-5 border-error/40 shadow-elevated">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-error-container text-on-error-container shrink-0">
            <ShieldAlert className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="font-headline text-headline-md text-on-surface">Account Disabled</h1>
            <p className="text-body-sm text-on-surface-variant">
              This GitUni account has been disabled by a System Administrator and cannot access protected workspaces or repository analyses.
            </p>
          </div>
        </div>
        {details ? <DisableReasonBox details={details} /> : null}
        <p className="text-xs text-on-surface-variant">
          If you believe this was a mistake or would like your account reviewed, please contact your GitUni System Administrator.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-outline-variant">
          {user ? (
            <form action={signOutAction.bind(null, "global")}>
              <button type="submit" className="h-10 px-4 rounded-lg bg-primary text-on-primary font-label text-label-lg hover:opacity-90 transition-opacity">Sign out</button>
            </form>
          ) : (
            <Link href="/login" className="inline-flex items-center justify-center h-10 px-4 rounded-lg bg-primary text-on-primary font-label text-label-lg hover:opacity-90 transition-opacity">Back to Sign in</Link>
          )}
          <Link href="/" className="inline-flex items-center justify-center h-10 px-4 rounded-lg border border-outline-variant bg-surface text-on-surface font-label text-label-lg hover:bg-surface-container transition-colors">Back to home</Link>
        </div>
      </Card>
    </div>
  );
}
