import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, Droplets, ShieldCheck } from "lucide-react";
import { signOutAction } from "@/app/auth/actions";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { AdminBreadcrumb, AdminNavigation } from "@/app/admin/AdminNavigation";

export const metadata: Metadata = {
  title: { default: "Admin · Dairybuy", template: "%s · Dairybuy Admin" },
  robots: { index: false, follow: false, noarchive: true },
};

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/admin" className={compact
      ? "inline-flex min-w-0 items-center gap-2 text-base font-bold tracking-tight text-slate-950 no-underline"
      : "mb-8 flex items-center gap-3 rounded-2xl px-2 py-1 text-slate-950 no-underline"}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm shadow-sky-900/15">
        <Droplets aria-hidden="true" size={21} strokeWidth={2} />
      </span>
      <span className="min-w-0">
        <span className="block text-lg font-bold leading-tight tracking-tight">Dairybuy</span>
        <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-sky-700">Admin workspace</span>
      </span>
    </Link>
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
  const { user } = await requireAdmin();
  const adminEmail = user.email?.trim() || "Verified Admin";

  return (
    <div data-admin-shell className="min-h-[100dvh] bg-[#F7FAFC] text-slate-900 md:flex">
      <a href="#admin-main-content" className="sr-only z-50 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-sky-800 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to main content</a>

      <aside className="hidden h-[100dvh] w-72 shrink-0 border-r border-slate-200/80 bg-white px-5 py-6 md:sticky md:top-0 md:flex md:flex-col">
        <Brand />
        <nav aria-label="Admin navigation" className="min-h-0 flex-1 overflow-y-auto pr-1">
          <AdminNavigation />
        </nav>
        <div className="mb-4 rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-50 to-white p-4">
          <div className="flex items-center gap-2 text-sky-800">
            <ShieldCheck aria-hidden="true" size={15} />
            <p className="text-[10px] font-bold uppercase tracking-[0.14em]">Verified access</p>
          </div>
          <p className="mt-2 break-all text-sm font-semibold text-slate-900">{adminEmail}</p>
          <p className="mt-1 text-xs leading-5 text-slate-600">Primary Admin · Full operational access</p>
        </div>
        <SignOutForm />
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 pt-[env(safe-area-inset-top)] shadow-sm shadow-slate-900/[0.03] backdrop-blur md:hidden">
          <div className="flex min-h-16 items-center justify-between gap-3 px-4">
            <Brand compact />
            <details className="group relative">
              <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 shadow-sm focus-visible:outline-2 focus-visible:outline-sky-600 [&::-webkit-details-marker]:hidden">
                <span>Menu</span>
                <ChevronDown aria-hidden="true" size={16} className="text-slate-400 transition group-open:rotate-180" />
              </summary>
              <div className="absolute right-0 top-[calc(100%+0.65rem)] max-h-[min(72dvh,38rem)] w-[min(92vw,25rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-900/10">
                <div className="mb-4 rounded-xl border border-sky-100 bg-sky-50 p-3">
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

        <AdminBreadcrumb />
        <div id="admin-main-content" className="min-h-[calc(100dvh-4rem)]">{children}</div>
      </div>
    </div>
  );
}
