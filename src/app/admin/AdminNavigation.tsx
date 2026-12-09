"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const groups = [
  {
    label: "Workspace",
    links: [
      { href: "/admin", label: "Overview", short: "Home" },
      { href: "/admin/orders", label: "One-time orders", short: "Orders" },
      { href: "/admin/subscription-deliveries", label: "Deliveries", short: "Deliveries" },
    ],
  },
  {
    label: "Finance",
    links: [
      { href: "/admin/reports", label: "Reports", short: "Reports" },
      { href: "/admin/subscription-refunds", label: "Refunds", short: "Refunds" },
      { href: "/admin/cod", label: "COD & cash", short: "COD cash" },
    ],
  },
  {
    label: "Manage",
    links: [
      { href: "/admin/inventory", label: "Inventory", short: "Stock" },
      { href: "/admin/customers", label: "Customers", short: "Customers" },
      { href: "/admin/catalogue", label: "Catalogue", short: "Catalogue" },
      { href: "/admin/vendors", label: "Vendors", short: "Vendors" },
      { href: "/admin/pricing", label: "Pricing", short: "Pricing" },
      { href: "/admin/settings", label: "Settings", short: "Settings" },
    ],
  },
] as const;

const pageTitles = groups.flatMap((group) => group.links).reduce<Record<string, string>>(
  (titles, item) => ({ ...titles, [item.href]: item.label }),
  {},
);

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminNavigation({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();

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
            {group.links.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={mobile
                    ? `flex min-h-12 items-center rounded-xl border px-3 py-2 text-sm font-semibold no-underline transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${active ? "border-sky-200 bg-sky-50 text-sky-900" : "border-slate-200 bg-white text-slate-700 hover:border-sky-200 hover:bg-sky-50"}`
                    : `flex min-h-10 items-center rounded-xl border-l-2 px-3 py-2 text-sm no-underline transition focus-visible:outline-2 focus-visible:outline-sky-600 ${active ? "border-sky-600 bg-sky-50 font-semibold text-sky-900" : "border-transparent font-medium text-slate-700 hover:bg-slate-50 hover:text-sky-800"}`}
                >
                  {mobile ? item.short : item.label}
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}

export function AdminBreadcrumb() {
  const pathname = usePathname();
  const title = pageTitles[pathname] ?? Object.entries(pageTitles)
    .filter(([href]) => href !== "/admin" && pathname.startsWith(`${href}/`))
    .sort(([a], [b]) => b.length - a.length)[0]?.[1] ?? "Admin workspace";

  return (
    <div className="hidden min-h-14 items-center justify-between border-b border-slate-200 bg-white px-6 lg:flex">
      <p className="text-sm text-slate-500">
        <span className="font-semibold text-slate-800">Admin</span>
        <span aria-hidden="true" className="mx-2 text-slate-300">/</span>
        <span aria-current="page" className="font-medium text-slate-700">{title}</span>
      </p>
      <span className="text-xs font-medium text-slate-400">Primary Admin workspace</span>
    </div>
  );
}
