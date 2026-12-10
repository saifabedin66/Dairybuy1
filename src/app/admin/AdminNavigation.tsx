"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Banknote,
  BarChart3,
  Boxes,
  LayoutDashboard,
  MapPinned,
  Package,
  Settings,
  ShoppingBag,
  Store,
  Tags,
  Truck,
  Users,
  Wallet,
} from "lucide-react";

const groups = [
  {
    label: "Workspace",
    links: [
      { href: "/admin", label: "Overview", short: "Home", icon: LayoutDashboard },
      { href: "/admin/orders", label: "One-time orders", short: "Orders", icon: ShoppingBag },
      { href: "/admin/subscription-deliveries", label: "Deliveries", short: "Deliveries", icon: Truck },
    ],
  },
  {
    label: "Finance",
    links: [
      { href: "/admin/reports", label: "Reports", short: "Reports", icon: BarChart3 },
      { href: "/admin/subscription-refunds", label: "Refunds", short: "Refunds", icon: Wallet },
      { href: "/admin/subscription-vendor-settlements", label: "Vendor settlements", short: "Settlements", icon: Banknote },
      { href: "/admin/cod", label: "COD & cash", short: "COD cash", icon: Banknote },
    ],
  },
  {
    label: "Manage",
    links: [
      { href: "/admin/inventory", label: "Inventory", short: "Stock", icon: Boxes },
      { href: "/admin/customers", label: "Customers", short: "Customers", icon: Users },
      { href: "/admin/catalogue", label: "Catalogue", short: "Catalogue", icon: Package },
      { href: "/admin/vendors", label: "Vendors", short: "Vendors", icon: Store },
      { href: "/admin/service-areas", label: "Service areas", short: "Areas", icon: MapPinned },
      { href: "/admin/delivery-slots", label: "Delivery slots", short: "Slots", icon: Truck },
      { href: "/admin/pricing", label: "Pricing", short: "Pricing", icon: Tags },
      { href: "/admin/settings", label: "Settings", short: "Settings", icon: Settings },
    ],
  },
] as const;

const pageTitles: Record<string, string> = {};
for (const group of groups) {
  for (const item of group.links) {
    pageTitles[item.href] = item.label;
  }
}

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminNavigation({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();

  return (
    <>
      {groups.map((group) => (
        <section key={group.label} className={mobile ? "min-w-0" : "mb-7"}>
          <h2 className={mobile
            ? "mb-2 px-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400"
            : "mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400"}>
            {group.label}
          </h2>
          <div className={mobile ? "grid grid-cols-2 gap-2" : "grid gap-1"}>
            {group.links.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={mobile
                    ? `flex min-h-12 min-w-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold no-underline transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${active ? "border-sky-200 bg-sky-50 text-sky-900 shadow-sm" : "border-slate-200 bg-white text-slate-700 hover:border-sky-200 hover:bg-sky-50"}`
                    : `group flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-sm no-underline transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${active ? "border-sky-100 bg-sky-50 font-semibold text-sky-900 shadow-sm" : "border-transparent font-medium text-slate-600 hover:border-slate-100 hover:bg-slate-50 hover:text-slate-950"}`}
                >
                  <span className={mobile
                    ? `flex size-7 shrink-0 items-center justify-center rounded-lg ${active ? "bg-white text-sky-700" : "bg-slate-50 text-slate-500"}`
                    : `flex size-8 shrink-0 items-center justify-center rounded-lg transition ${active ? "bg-white text-sky-700" : "bg-transparent text-slate-400 group-hover:bg-white group-hover:text-sky-700"}`}>
                    <Icon aria-hidden="true" size={17} strokeWidth={1.8} />
                  </span>
                  <span className="min-w-0 truncate">{mobile ? item.short : item.label}</span>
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
    <div className="hidden min-h-16 items-center justify-between border-b border-slate-200/80 bg-white/90 px-8 backdrop-blur lg:flex">
      <p className="text-sm text-slate-500">
        <span className="font-semibold text-slate-800">Admin</span>
        <span aria-hidden="true" className="mx-2 text-slate-300">/</span>
        <span aria-current="page" className="font-semibold text-slate-900">{title}</span>
      </p>
      <span className="inline-flex items-center gap-2 rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-500" />
        Primary Admin workspace
      </span>
    </div>
  );
}
