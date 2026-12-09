"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Github, Lock, ShieldAlert, Unlink } from "lucide-react";
import type { GitHubConnectionPublic } from "@gituni/contracts";
import { Button } from "@/components/ui/Button";
import { Alert, Badge, Card } from "@/components/ui/Primitives";

export interface GitHubConnectionCardProps {
  readonly connection: GitHubConnectionPublic | null;
  readonly nextPath?: string;
  readonly statusMessage?: string;
  readonly errorMessage?: string;
}

function PrivateConsentForm({ nextPath }: { readonly nextPath: string }) {
  const [checked, setChecked] = useState(false);
  return (
    <form
      method="POST"
      action="/api/github/connect/start"
      className="rounded bg-surface border border-outline-variant p-4 space-y-3"
    >
      <input type="hidden" name="mode" value="private" />
      <input type="hidden" name="next" value={nextPath} />
      <input type="hidden" name="consent" value={checked ? "confirmed" : ""} />
      <div className="flex items-start gap-2 text-body-sm text-on-surface-variant">
        <Lock className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          <strong className="text-on-surface">Private repository access:</strong> GitUni only
          reads source code to compute static metrics and graphs. GitHub&apos;s{" "}
          <code className="font-mono">repo</code> OAuth scope technically also allows write
          access. You can revoke it at any time.
        </p>
      </div>
      <label className="flex items-center gap-2 text-body-sm text-on-surface cursor-pointer">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="accent-secondary" />
        I explicitly authorize read access to my private repositories.
      </label>
      <Button type="submit" variant="outline" size="sm" disabled={!checked}>
        Enable private repositories
      </Button>
    </form>
  );
}

function ConnectionBanners(props: {
  readonly statusMessage?: string;
  readonly localMsg: string | null;
  readonly errorMessage?: string;
  readonly isRevoked: boolean;
}) {
  return (
    <>
      {props.statusMessage ? <Alert tone="success">{props.statusMessage}</Alert> : null}
      {props.localMsg ? <Alert tone="info">{props.localMsg}</Alert> : null}
      {props.errorMessage ? <Alert tone="error">{props.errorMessage}</Alert> : null}
      {props.isRevoked ? (
        <Alert tone="warning" title="Reconnect GitHub required">
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
            Your GitHub grant was revoked or expired. Reconnect to resume repository imports.
          </span>
        </Alert>
      ) : null}
    </>
  );
}

function ConnectPublicForm({ nextPath }: { readonly nextPath: string }) {
  return (
    <form method="POST" action="/api/github/connect/start" className="space-y-3">
      <input type="hidden" name="mode" value="public" />
      <input type="hidden" name="next" value={nextPath} />
      <p className="font-body text-body-md text-on-surface-variant">
        Connect GitHub with minimal public read scope (<code className="font-mono">read:user</code>) to list and analyze Next.js + TypeScript repositories.
      </p>
      <Button type="submit" variant="inverse"><Github className="w-4 h-4" aria-hidden="true" />Connect GitHub Account</Button>
    </form>
  );
}

export function GitHubConnectionCard({
  connection,
  nextPath = "/settings/profile",
  statusMessage,
  errorMessage,
}: GitHubConnectionCardProps) {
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
    <Card className="p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-4">
        <div className="flex items-center gap-2">
          <Github className="w-5 h-5 text-on-surface" aria-hidden="true" />
          <h2 className="font-title text-title-lg text-on-surface">GitHub repository access</h2>
        </div>
        <Badge tone={isActive ? "success" : isRevoked ? "error" : "neutral"}>
          {isActive ? `Connected: @${connection.github_login}` : isRevoked ? "Authorization revoked" : "Not connected"}
        </Badge>
      </div>
      <ConnectionBanners statusMessage={statusMessage} localMsg={localMsg} errorMessage={errorMessage} isRevoked={isRevoked} />
      {isActive ? (
        <div className="space-y-4">
          <p className="font-body text-body-sm text-on-surface-variant">
            Scopes: <span className="font-mono text-on-surface">{connection.scopes.join(", ") || "read:user"}</span>
            {" · "}Private repos: <strong>{connection.private_access_granted ? "Enabled" : "Public only"}</strong>
          </p>
          {!connection.private_access_granted ? <PrivateConsentForm nextPath={nextPath} /> : null}
          <Button variant="outline" size="sm" loading={disconnecting} onClick={handleDisconnect}>
            <Unlink className="w-4 h-4" aria-hidden="true" />Disconnect GitHub (keeps analyses)
          </Button>
        </div>
      ) : (
        <ConnectPublicForm nextPath={nextPath} />
      )}
    </Card>
  );
}
