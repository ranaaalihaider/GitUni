"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, FileCheck2, LayoutDashboard, Mail, ShieldCheck, Users } from "lucide-react";

const ADMIN_TABS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/admin/users", label: "Users", icon: Users, exact: false },
  { href: "/admin/jobs", label: "Analysis Jobs", icon: Activity, exact: false },
  { href: "/admin/audit", label: "Audit Log", icon: FileCheck2, exact: false },
  { href: "/admin/email", label: "Email / SMTP", icon: Mail, exact: false },
] as const;

export function AdminShellHeader() {
  const pathname = usePathname();
  return (
    <section className="rounded-xl border border-outline-variant bg-surface-container-lowest shadow-card overflow-hidden">
      <div className="px-4 py-2.5 bg-warning-container border-b border-warning/35 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-on-warning-container">
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="font-mono text-xs font-bold uppercase tracking-wider">ADMIN · Platform Administration</span>
        </div>
        <span className="font-mono text-[11px] text-on-warning-container/85">
          Operational metadata only · All sensitive reads &amp; status changes are audited
        </span>
      </div>
      <nav aria-label="Platform administration sections" className="px-4 py-2.5 flex flex-wrap items-center gap-1.5 bg-surface/65">
        {ADMIN_TABS.map(({ href, label, icon: Icon, exact }) => {
          const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono text-xs font-semibold transition-all ${
                active
                  ? "bg-primary text-on-primary shadow-btn-primary"
                  : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </section>
  );
}
