import type { ReactNode } from "react";
import Link from "next/link";
import { CheckCircle2, Lock } from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Card } from "@/components/ui/Primitives";

export interface AuthShellProps {
  readonly title: string;
  readonly subtitle: string;
  readonly activeTab?: "login" | "register";
  readonly children: ReactNode;
}

const HIGHLIGHTS: readonly string[] = [
  "Deterministic AST static metrics without executing repository code",
  "Typed Next.js + TypeScript dependency graphs & layer-violation checks",
  "Automatic architecture diagrams & commit-to-commit evolution views",
];

function AuthSidebar({ title, subtitle }: { readonly title: string; readonly subtitle: string }) {
  return (
    <aside className="md:col-span-5 bg-surface border-b md:border-b-0 md:border-r border-outline-variant p-6 sm:p-8 flex flex-col justify-between gap-6">
      <div className="space-y-4">
        <h1 className="font-headline text-headline-md text-on-surface">{title}</h1>
        <p className="font-body text-body-md text-on-surface-variant">{subtitle}</p>
        <ul className="space-y-2.5 pt-2">
          {HIGHLIGHTS.map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-body-sm text-on-surface-variant">
              <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex items-start gap-2 pt-4 border-t border-outline-variant text-body-sm text-on-surface-variant">
        <Lock className="w-4 h-4 text-secondary shrink-0 mt-0.5" aria-hidden="true" />
        <span>GitUni uses GitHub OAuth and never collects your GitHub password.</span>
      </div>
    </aside>
  );
}

function AuthModeTabs({ activeTab }: { readonly activeTab: "login" | "register" }) {
  return (
    <div role="tablist" aria-label="Authentication mode" className="grid grid-cols-2 p-1 rounded bg-surface border border-outline-variant">
      <Link role="tab" aria-selected={activeTab === "login"} href="/login" className={`text-center py-1.5 rounded font-label text-label-lg transition-colors ${activeTab === "login" ? "bg-surface-container-lowest text-on-surface shadow-sm" : "text-on-surface-variant hover:text-on-surface"}`}>
        Sign in
      </Link>
      <Link role="tab" aria-selected={activeTab === "register"} href="/register" className={`text-center py-1.5 rounded font-label text-label-lg transition-colors ${activeTab === "register" ? "bg-surface-container-lowest text-on-surface shadow-sm" : "text-on-surface-variant hover:text-on-surface"}`}>
        Create account
      </Link>
    </div>
  );
}

export function AuthShell({ title, subtitle, activeTab, children }: AuthShellProps) {
  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <header className="h-16 bg-surface-container-lowest border-b border-outline-variant">
        <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between">
          <BrandLogo href="/" />
          <Link href="/" className="font-label text-label-lg text-on-surface-variant hover:text-on-surface">Back to home</Link>
        </div>
      </header>
      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <Card className="max-w-4xl w-full overflow-hidden grid grid-cols-1 md:grid-cols-12">
          <AuthSidebar title={title} subtitle={subtitle} />
          <section className="md:col-span-7 p-6 sm:p-8 flex flex-col gap-5">
            {activeTab ? <AuthModeTabs activeTab={activeTab} /> : null}
            {children}
          </section>
        </Card>
      </main>
    </div>
  );
}
