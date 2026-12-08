import type { ReactNode } from "react";
import Link from "next/link";
import { requireAdmin } from "@/lib/services/admin-authorization";

const navigation = [
  { href: "/admin", label: "Overview", shortLabel: "Home" },
  { href: "/admin/reports", label: "Reports", shortLabel: "Reports" },
  { href: "/admin/settings", label: "Settings", shortLabel: "Settings" },
  { href: "/admin/orders", label: "One-time orders", shortLabel: "Orders" },
  { href: "/admin/subscription-deliveries", label: "Subscription deliveries", shortLabel: "Deliveries" },
  { href: "/admin/subscription-refunds", label: "Subscription refunds", shortLabel: "Refunds" },
  { href: "/admin/cod", label: "COD & cash", shortLabel: "COD cash" },
  { href: "/admin/inventory", label: "Inventory", shortLabel: "Stock" },
  { href: "/admin/customers", label: "Customers", shortLabel: "Customers" },
  { href: "/admin/catalogue", label: "Catalogue", shortLabel: "Catalogue" },
  { href: "/admin/vendors", label: "Vendors", shortLabel: "Vendors" },
  { href: "/admin/pricing", label: "Pricing", shortLabel: "Pricing" },
] as const;

function AdminNavigation({ mobile = false }: { mobile?: boolean }) {
  return (
    <nav
      aria-label="Admin navigation"
      className={mobile ? "flex gap-2 overflow-x-auto px-4 pb-3 [scrollbar-width:thin]" : "grid gap-1"}
    >
      {navigation.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-label={item.label}
          className={mobile
            ? "min-h-11 shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            : "flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-medium text-slate-700 no-underline transition hover:bg-sky-50 hover:text-sky-800 focus-visible:outline-2 focus-visible:outline-sky-600"}
        >
          {mobile ? (
            <>
              <span className="sm:hidden">{item.shortLabel}</span>
              <span className="hidden sm:inline">{item.label}</span>
            </>
          ) : item.label}
        </Link>
      ))}
    </nav>
  );
}

export default async function AdminLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  await requireAdmin();

  return (
    <div data-admin-shell className="min-h-[100dvh] bg-slate-50 text-slate-900 md:flex">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white px-4 py-6 md:flex md:flex-col">
        <Link href="/admin" className="mb-8 rounded-xl px-3 py-2 text-lg font-bold tracking-tight text-slate-950 no-underline">
          Dairybuy <span className="text-sky-700">Admin</span>
        </Link>
        <AdminNavigation />
        <div className="mt-auto rounded-2xl border border-sky-100 bg-sky-50 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-sky-900">Access level</p>
          <p className="mt-1 text-sm font-semibold text-slate-900">Primary Super Admin</p>
          <p className="mt-1 text-xs leading-5 text-slate-600">One verified Admin identity controls Dairybuy operations.</p>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur md:hidden">
          <div className="px-4 py-3">
            <Link href="/admin" className="text-base font-bold tracking-tight text-slate-950 no-underline">
              Dairybuy <span className="text-sky-700">Admin</span>
            </Link>
          </div>
          <AdminNavigation mobile />
        </header>
        <div className="min-h-[calc(100dvh-7rem)]">{children}</div>
      </div>
    </div>
  );
}
