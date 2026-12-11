import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireAdminPage } from "@/lib/admin/guard";
import { AdminShellHeader } from "@/features/admin/shell/AdminShellHeader";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Platform Administration · GitUni",
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { readonly children: ReactNode }) {
  await requireAdminPage();
  return (
    <div className="space-y-5">
      <AdminShellHeader />
      <div className="min-w-0 space-y-5">{children}</div>
    </div>
  );
}
