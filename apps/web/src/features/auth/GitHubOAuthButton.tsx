import { Github } from "lucide-react";
import { signInWithGitHubAction } from "@/lib/auth/actions";

export interface GitHubOAuthButtonProps {
  readonly nextPath?: string;
  readonly label?: string;
}

export function GitHubOAuthButton({
  nextPath = "/repositories",
  label = "Continue with GitHub",
}: GitHubOAuthButtonProps) {
  return (
    <form action={signInWithGitHubAction.bind(null, nextPath)}>
      <button
        type="submit"
        className="w-full h-10 inline-flex items-center justify-center gap-2 px-4 rounded bg-inverse-surface text-inverse-on-surface font-label text-label-lg hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary transition-opacity duration-state-change"
      >
        <Github className="w-4 h-4" aria-hidden="true" />
        {label}
      </button>
    </form>
  );
}
