import type { ReactNode } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Primitives";

export interface EmptyStateProps {
  readonly title: string;
  readonly description: string;
  readonly actionLabel?: string;
  readonly actionHref?: string;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  actionHref,
}: EmptyStateProps) {
  return (
    <Card className="p-8 text-center flex flex-col items-center gap-3">
      <h2 className="font-title text-title-lg text-on-surface">{title}</h2>
      <p className="font-body text-body-md text-on-surface-variant max-w-md">
        {description}
      </p>
      {actionLabel && actionHref ? (
        <Link
          href={actionHref}
          className="mt-2 inline-flex items-center justify-center h-9 px-4 rounded bg-primary text-on-primary font-label text-label-lg hover:opacity-90"
        >
          {actionLabel}
        </Link>
      ) : null}
    </Card>
  );
}

export interface PageSkeletonProps {
  readonly lines?: number;
}

export function PageSkeleton({ lines = 4 }: PageSkeletonProps) {
  return (
    <div aria-busy="true" aria-label="Loading content" className="space-y-4">
      <div className="h-8 w-64 rounded bg-surface-container animate-pulse" />
      <Card className="p-6 space-y-3">
        {Array.from({ length: lines }).map((_, idx) => (
          <div key={idx} className="h-4 rounded bg-surface-container animate-pulse" />
        ))}
      </Card>
    </div>
  );
}

export interface ErrorStateProps {
  readonly title: string;
  readonly description: string;
  readonly children?: ReactNode;
}

export function ErrorState({ title, description, children }: ErrorStateProps) {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <Card className="max-w-md w-full p-6 space-y-4">
        <div className="space-y-1">
          <h1 className="font-headline text-headline-md text-on-surface">{title}</h1>
          <p className="font-body text-body-md text-on-surface-variant">{description}</p>
        </div>
        {children ? <div className="flex flex-wrap gap-3">{children}</div> : null}
      </Card>
    </div>
  );
}
