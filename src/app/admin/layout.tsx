import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { signOutAction } from "@/app/auth/actions";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { AdminBreadcrumb, AdminNavigation } from "@/app/admin/AdminNavigation";

export const metadata: Metadata = {
  title: { default: "Admin · Dairybuy", template: "%s · Dairybuy Admin" },
  robots: { index: false, follow: false, noarchive: true },
};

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
  const { user } = await requireAdmin();
  const adminEmail = user.email?.trim() || "Verified Admin";

  return (
    <div data-admin-shell className="min-h-[100dvh] bg-slate-50 text-slate-900 md:flex">
      <a href="#admin-main-content" className="sr-only z-50 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-sky-800 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to main content</a>
      <aside className="hidden h-[100dvh] w-64 shrink-0 border-r border-slate-200 bg-white px-4 py-6 md:sticky md:top-0 md:flex md:flex-col">
        <Link href="/admin" className="mb-7 rounded-xl px-3 py-2 text-lg font-bold tracking-tight text-slate-950 no-underline">
          Dairybuy <span className="text-sky-700">Admin</span>
        </Link>
        <nav aria-label="Admin navigation" className="min-h-0 flex-1 overflow-y-auto">
          <AdminNavigation />
        </nav>
        <div className="mb-4 rounded-2xl border border-sky-100 bg-sky-50 p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-sky-800">Signed in as</p>
          <p className="mt-1 break-all text-sm font-semibold text-slate-900">{adminEmail}</p>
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
                  <p className="mt-1 break-all text-sm font-semibold text-slate-900">{adminEmail}</p>
                </div>
                <nav aria-label="Admin navigation">
                  <AdminNavigation mobile />
                </nav>
                <SignOutForm mobile />
              </div>
            </details>
          </div>
        </header>
        <div id="admin-main-content" className="min-h-[calc(100dvh-3.5rem)]"><AdminBreadcrumb />{children}</div>
      </div>
    </div>
  );
}
