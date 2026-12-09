"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Package, ReceiptText, UserRound, Wallet } from "lucide-react";

const items = [
  { label: "Home", href: "/", icon: Home },
  { label: "Shop", href: "/products", icon: Package },
  { label: "Orders", href: "/account/orders", icon: ReceiptText },
  { label: "Wallet", href: "/account/wallet", icon: Wallet },
  { label: "Account", href: "/account", icon: UserRound },
] as const;

export function MobileBottomNav() {
  const pathname = usePathname();
  if (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/signup")
  ) {
    return null;
  }
  return (
    <nav aria-label="Quick navigation" className="db-mobile-nav">
      {items.map(({ label, href, icon: Icon }) => {
        const active =
          href === "/"
            ? pathname === "/"
            : pathname === href ||
              (href === "/account" && pathname === "/account") ||
              (href !== "/account" && pathname.startsWith(`${href}/`));
        return (
          <Link
            key={label}
            href={href}
            className={active ? "active" : ""}
            aria-current={active ? "page" : undefined}
          >
            <span className="db-nav-icon">
              <Icon aria-hidden="true" />
            </span>
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
