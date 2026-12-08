import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { signOutAction } from "@/app/auth/actions";
import { requireAdmin } from "@/lib/services/admin-authorization";

export const metadata: Metadata = {
  title: { default: "Admin · Dairybuy", template: "%s · Dairybuy Admin" },
  robots: { index: false, follow: false, noarchive: true },
};

const groups = [
  {
    label: "Workspace",
    links: [
      { href: "/admin", label: "Overview", short: "Home", description: "Daily operations snapshot" },
      { href: "/admin/orders", label: "One-time orders", short: "Orders", description: "Review and process orders" },
      { href: "/admin/subscription-deliveries", label: "Deliveries", short: "Deliveries", description: "Manage subscription runs" },
    ],
  },
  {
    label: "Finance",
    links: [
      { href: "/admin/reports", label: "Reports & analytics", short: "Reports", description: "Sales and order summaries" },
      { href: "/admin/subscription-refunds", label: "Refunds", short: "Refunds", description: "Review subscription refunds" },
      { href: "/admin/cod", label: "COD & cash", short: "COD cash", description: "Cash collection and handover" },
    ],
  },
  {
    label: "Manage",
    links: [
      { href: "/admin/inventory", label: "Inventory", short: "Stock", description: "Receipts and stock movements" },
      { href: "/admin/customers", label: "Customers", short: "Customers", description: "Customer accounts" },
      { href: "/admin/catalogue", label: "Catalogue", short: "Catalogue", description: "Products and variants" },
      { href: "/admin/vendors", label: "Vendors", short: "Vendors", description: "Supplier records" },
      { href: "/admin/pricing", label: "Pricing", short: "Pricing", description: "Vendor rate history" },
      { href: "/admin/settings", label: "Settings", short: "Settings", description: "Reviewed platform settings" },
    ],
  },
] as const;

function AdminLinks({ mobile = false }: { mobile?: boolean }) {
  return (
    <>
      {groups.map((group) => (
        <section key={group.label} className={mobile ? "min-w-0" : "mb-6"}>
          <h2 className={mobile
            ? "mb-2 px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400"
            : "mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400"}>
            {group.label}
          </h2>
          <div className={mobile ? "grid grid-cols-2 gap-2" : "grid gap-1"}>
            {group.links.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-label={item.label}
                className={mobile
                  ? "flex min-h-12 items-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 no-underline transition hover:border-sky-200 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                  : "flex min-h-10 items-center rounded-xl px-3 py-2 text-sm font-medium text-slate-700 no-underline transition hover:bg-sky-50 hover:text-sky-800 focus-visible:outline-2 focus-visible:outline-sky-600"}
              >
                {mobile ? item.short : item.label}
              </Link>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function SignOutForm({ mobile = false }: { mobile?: boolean }) {
  return (
    <form action={signOutAction} className={mobile ? "mt-4 border-t border-slate-200 pt-3" : "mt-auto border-t border-slate-200 pt-4"}>
      <button
        type="submit"
        className="flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
      >
        Sign out of Admin
      </button>
    </form>
  );
}

export default async function AdminLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  await requireAdmin();

  return (
    <div data-admin-shell className="min-h-[100dvh] bg-slate-50 text-slate-900 md:flex">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white px-4 py-6 md:flex md:flex-col">
        <Link href="/admin" className="mb-7 rounded-xl px-3 py-2 text-lg font-bold tracking-tight text-slate-950 no-underline">
          Dairybuy <span className="text-sky-700">Admin</span>
        </Link>
        <nav aria-label="Admin navigation" className="min-h-0 flex-1 overflow-y-auto">
          <AdminLinks />
        </nav>
        <div className="mb-4 rounded-2xl border border-sky-100 bg-sky-50 p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-sky-800">Signed in as</p>
          <p className="mt-1 break-all text-sm font-semibold text-slate-900">dairybuy@gmail.com</p>
          <p className="mt-1 text-xs leading-5 text-slate-600">Primary Admin · Full operational access</p>
        </div>
        <SignOutForm />
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 pt-[env(safe-area-inset-top)] shadow-sm backdrop-blur md:hidden">
          <div className="flex min-h-14 items-center justify-between gap-3 px-4">
            <Link href="/admin" className="text-base font-bold tracking-tight text-slate-950 no-underline">
              Dairybuy <span className="text-sky-700">Admin</span>
            </Link>
            <details className="group relative">
              <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 focus-visible:outline-2 focus-visible:outline-sky-600 [&::-webkit-details-marker]:hidden">
                <span>Menu</span>
                <span aria-hidden="true" className="text-slate-400 transition group-open:rotate-180">⌄</span>
              </summary>
              <div className="absolute right-0 top-[calc(100%+0.65rem)] max-h-[min(72dvh,38rem)] w-[min(92vw,24rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl">
                <div className="mb-4 rounded-xl bg-sky-50 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-sky-800">Primary Admin</p>
                  <p className="mt-1 break-all text-sm font-semibold text-slate-900">dairybuy@gmail.com</p>
                </div>
                <nav aria-label="Admin navigation">
                  <AdminLinks mobile />
                </nav>
                <SignOutForm mobile />
              </div>
            </details>
          </div>
        </header>
        <div className="min-h-[calc(100dvh-3.5rem)]">{children}</div>
      </div>
    </div>
  );
}
