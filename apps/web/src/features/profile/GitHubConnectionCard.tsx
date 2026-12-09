"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Github, Lock, ShieldAlert, Unlink } from "lucide-react";
import type { GitHubConnectionPublic } from "@gituni/contracts";
import { Button } from "@/components/ui/Button";
import { Alert, Card } from "@/components/ui/Primitives";

export interface GitHubConnectionCardProps {
  readonly connection: GitHubConnectionPublic | null;
  readonly nextPath?: string;
  readonly statusMessage?: string;
  readonly errorMessage?: string;
}

function PrivateConsentForm({ nextPath }: { readonly nextPath: string }) {
  const [checked, setChecked] = useState(false);
  return (
    <form method="POST" action="/api/github/connect/start" className="rounded-md border border-warning/40 bg-warning-container/75 p-3.5 space-y-3">
      <input type="hidden" name="mode" value="private" />
      <input type="hidden" name="next" value={nextPath} />
      <input type="hidden" name="consent" value={checked ? "confirmed" : ""} />
      <div className="flex items-start gap-2 text-xs text-on-warning-container leading-relaxed">
        <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          <strong>Private repository access:</strong> GitUni only reads source code to compute static metrics and graphs. GitHub&apos;s <code className="font-mono">repo</code> OAuth scope technically also allows write access. You can revoke it at any time.
        </p>
      </div>
      <label className="flex items-start gap-2 text-xs text-on-surface cursor-pointer">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 accent-primary" />
        <span>I explicitly authorize read access to my private repositories.</span>
      </label>
      <Button type="submit" variant="outline" size="sm" disabled={!checked} className="w-full">
        Enable private repositories
      </Button>
    </form>
  );
}

function ConnectionBanners(props: { readonly statusMessage?: string; readonly localMsg: string | null; readonly errorMessage?: string; readonly isRevoked: boolean }) {
  return (
    <>
      {props.statusMessage ? <Alert tone="success">{props.statusMessage}</Alert> : null}
      {props.localMsg ? <Alert tone="info">{props.localMsg}</Alert> : null}
      {props.errorMessage ? <Alert tone="error">{props.errorMessage}</Alert> : null}
      {props.isRevoked ? (
        <Alert tone="warning" title="Reconnect GitHub required">
          <span className="inline-flex items-center gap-1.5"><ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />Your GitHub grant was revoked or expired. Reconnect to resume imports.</span>
        </Alert>
      ) : null}
    </>
  );
}

export function GitHubConnectionCard({ connection, nextPath = "/settings/profile", statusMessage, errorMessage }: GitHubConnectionCardProps) {
  const router = useRouter();
  const [disconnecting, setDisconnecting] = useState(false);
  const [localMsg, setLocalMsg] = useState<string | null>(null);
  const isActive = connection?.status === "active";
  const isRevoked = connection?.status === "revoked";

  async function handleDisconnect() {
    setDisconnecting(true);
    const res = await fetch("/api/github/disconnect", { method: "POST" });
    setDisconnecting(false);
    if (res.ok) { setLocalMsg("GitHub disconnected. Completed analyses were preserved."); router.refresh(); }
  }

  return (
    <Card className="p-5 space-y-4">
      <div id="github-access" className="flex items-start justify-between gap-2 scroll-mt-20">
        <div className="flex items-center gap-2">
          <Github className="w-4 h-4 text-on-surface" aria-hidden="true" />
          <h2 className="font-title text-title-sm text-on-surface">GitHub repository access</h2>
        </div>
        <span className={`font-mono text-[11px] px-2 py-0.5 rounded font-semibold shrink-0 ${isActive ? "bg-success-container text-on-success-container" : isRevoked ? "bg-error-container text-on-error-container" : "bg-surface-container text-on-surface-variant"}`}>
          {isActive ? `@${connection.github_login}` : isRevoked ? "Revoked" : "Disconnected"}
        </span>
      </div>
      <ConnectionBanners statusMessage={statusMessage} localMsg={localMsg} errorMessage={errorMessage} isRevoked={isRevoked} />
      {isActive ? (
        <div className="space-y-3.5">
          <div className="font-mono text-[11px] text-on-surface-variant flex flex-wrap items-center gap-1.5">
            <span>Scopes: <strong className="text-on-surface">{connection.scopes.join(", ") || "read:user"}</strong></span>
            <span>·</span>
            <span>Private: <strong className="text-on-surface">{connection.private_access_granted ? "Enabled" : "Public only"}</strong></span>
          </div>
          {!connection.private_access_granted ? <PrivateConsentForm nextPath={nextPath} /> : null}
          <button type="button" disabled={disconnecting} onClick={() => { void handleDisconnect(); }} className="w-full py-2 px-3 rounded border border-error/35 bg-error-container/75 text-on-error-container text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-error hover:text-on-error disabled:opacity-50 transition-colors">
            <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
            {disconnecting ? "Disconnecting…" : "Disconnect GitHub (keeps analyses)"}
          </button>
        </div>
      ) : (
        <form method="POST" action="/api/github/connect/start" className="space-y-3">
          <input type="hidden" name="mode" value="public" />
          <input type="hidden" name="next" value={nextPath} />
          <p className="text-body-sm text-on-surface-variant">Connect GitHub (<code className="font-mono">read:user</code>) to list and analyze Next.js + TypeScript repositories.</p>
          <Button type="submit" variant="primary" size="sm" className="w-full"><Github className="w-4 h-4" aria-hidden="true" />Connect GitHub Account</Button>
        </form>
      )}
    </Card>
  );
}
