import Link from "next/link";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

export interface PublicNavbarProps {
  readonly isAuthenticated: boolean;
  readonly isAdmin?: boolean;
}

const NAV_LINKS: readonly { readonly href: string; readonly label: string }[] = [
  { href: "/#features", label: "Capabilities" },
  { href: "/#pipeline", label: "Pipeline" },
  { href: "/#classification", label: "Verdicts" },
  { href: "/#authenticity", label: "Judging Rules" },
];

export function PublicNavbar({ isAuthenticated, isAdmin = false }: PublicNavbarProps) {
  return (
    <header className="sticky top-0 z-50 bg-surface-container-lowest/90 backdrop-blur-md border-b border-outline-variant/80 shadow-header">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-7 min-w-0">
          <BrandLogo href="/" size={32} />
          <nav aria-label="Primary" className="hidden md:flex items-center gap-6">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="font-label text-label-lg text-on-surface-variant hover:text-on-surface transition-colors duration-state-change"
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <ThemeToggle />
          {isAuthenticated ? (
            <Link
              href={isAdmin ? "/admin" : "/repositories"}
              className="inline-flex items-center justify-center h-9 px-4 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-btn-primary hover:opacity-90 transition-opacity duration-state-change"
            >
              {isAdmin ? "Admin Console" : "Open Workspace"}
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex items-center justify-center h-9 px-3.5 rounded-md border border-outline-variant bg-surface-container-lowest text-on-surface font-label text-label-lg hover:bg-surface-container transition-colors duration-state-change"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center justify-center h-9 px-4 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-btn-primary hover:opacity-90 transition-opacity duration-state-change"
              >
                Get Started
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
