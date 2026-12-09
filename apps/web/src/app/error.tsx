"use client";

import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/shell/PageState";

export interface GlobalErrorProps {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
}

export default function GlobalError({ reset }: GlobalErrorProps) {
  return (
    <ErrorState
      title="Something went wrong"
      description="An unexpected error occurred. No sensitive account information was exposed. Try refreshing or return home."
    >
      <Button variant="primary" onClick={reset}>
        Try again
      </Button>
      <Link
        href="/"
        className="inline-flex items-center justify-center h-10 px-4 rounded border border-outline-variant bg-surface-container-lowest font-label text-label-lg text-on-surface hover:bg-surface-container"
      >
        Back to home
      </Link>
    </ErrorState>
  );
}
