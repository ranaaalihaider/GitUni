import Link from "next/link";
import { BrandLogo } from "@/components/ui/BrandLogo";

export interface PublicNavbarProps {
  readonly isAuthenticated: boolean;
}

export function PublicNavbar({ isAuthenticated }: PublicNavbarProps) {
  return (
    <header className="sticky top-0 z-50 bg-surface-container-lowest/90 backdrop-blur-md border-b border-outline-variant/80 shadow-header">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6 min-w-0">
          <BrandLogo href="/" />
          <nav aria-label="Primary" className="hidden md:flex items-center gap-5">
            <a
              href="#metrics"
              className="font-label text-label-lg text-on-surface-variant hover:text-on-surface transition-colors duration-state-change"
            >
              Metrics
            </a>
            <a
              href="#classification"
              className="font-label text-label-lg text-on-surface-variant hover:text-on-surface transition-colors duration-state-change"
            >
              Architecture
            </a>
          </nav>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {isAuthenticated ? (
            <Link
              href="/repositories"
              className="inline-flex items-center justify-center h-9 px-4 rounded bg-primary text-on-primary font-label text-label-lg hover:opacity-90 transition-opacity duration-state-change"
            >
              Open Workspace
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex items-center justify-center h-9 px-3 rounded border border-outline-variant bg-surface-container-lowest text-on-surface font-label text-label-lg hover:bg-surface-container transition-colors duration-state-change"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center justify-center h-9 px-4 rounded bg-inverse-surface text-inverse-on-surface font-label text-label-lg hover:opacity-90 transition-opacity duration-state-change"
              >
                Continue with GitHub
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
