"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, ShoppingBag, UserRound, X } from "lucide-react";
import { useBag } from "@/components/bag/BagContext";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Container } from "@/components/brand/Container";
import { LocationStrip } from "@/components/layout/LocationStrip";
import { signOutAction } from "@/app/auth/actions";

const navItems = [
  { label: "Home", href: "/" },
  { label: "Shop", href: "/products" },
  { label: "Dairybuy Wallet", href: "/account/wallet" },
  { label: "Subscriptions", href: "/account/subscriptions" },
  { label: "My Orders", href: "/account/orders" },
  { label: "About", href: "/about" },
  { label: "Contact", href: "/contact" },
  { label: "Account", href: "/account" },
] as const;

export function SiteHeader() {
  const pathname = usePathname();
  const { totalCount, openBag, isAuthenticated } = useBag();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  if (pathname.startsWith("/admin")) return null;

  return (
    <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-md">
      <LocationStrip />
      <Container className="flex min-h-14 items-center justify-between gap-3 py-1.5 sm:min-h-16 sm:gap-4 sm:py-2">
        <Link
          href="/"
          onClick={() => setMobileMenuOpen(false)}
          className="shrink-0 whitespace-nowrap no-underline"
        >
          <BrandLogo />
        </Link>

        <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
          {navItems.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-lg px-3.5 py-2 text-sm font-medium whitespace-nowrap no-underline transition-colors ${
                  active
                    ? "bg-[#F0F9FF] font-semibold text-[#0284C7]"
                    : "text-[#4D596B] hover:bg-[#F0F9FF]/70 hover:text-[#141923]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/products"
            className="hidden min-h-10 items-center justify-center rounded-xl bg-[#0284C7] px-4 text-sm font-semibold text-white whitespace-nowrap no-underline shadow-sm transition-colors hover:bg-[#0369A1] sm:inline-flex"
          >
            Shop Now
          </Link>

          <button
            type="button"
            onClick={openBag}
            aria-label={totalCount ? `Open bag, ${totalCount} items` : "Open bag"}
            className="relative inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm font-semibold text-[#141923] transition-colors hover:border-[#0284C7] hover:bg-[#F0F9FF]"
          >
            <ShoppingBag className="h-4 w-4 text-[#0284C7]" aria-hidden="true" />
            <span className="tabular-nums">{totalCount}</span>
          </button>

          <Link
            href={isAuthenticated ? "/account" : "/login"}
            aria-label={isAuthenticated ? "Open account" : "Login or open account"}
            className="hidden h-11 w-11 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white text-[#141923] transition-colors hover:border-[#0284C7] hover:bg-[#F0F9FF] sm:inline-flex"
          >
            <UserRound className="h-4 w-4" aria-hidden="true" />
          </Link>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-primary-nav"
            aria-label={
              mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"
            }
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white text-[#141923] lg:hidden"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </Container>

      {mobileMenuOpen ? (
        <nav
          id="mobile-primary-nav"
          aria-label="Mobile navigation"
          className="border-t border-[#E2E8F0] bg-white lg:hidden"
        >
          <Container className="flex flex-col gap-1 py-3">
            {navItems.map((item) => {
              const active =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold no-underline ${
                    active
                      ? "bg-[#F0F9FF] text-[#0284C7]"
                      : "text-[#4D596B] hover:bg-[#F0F9FF]/60 hover:text-[#141923]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            {isAuthenticated ? (
              <>
                <form action={signOutAction}>
                  <button
                    type="submit"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-11 w-full items-center rounded-xl px-4 text-left text-sm font-semibold text-[#9D174D] hover:bg-[#FFF5F8]"
                  >
                    Logout
                  </button>
                </form>
              </>
            ) : (
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold text-[#141923] no-underline hover:bg-[#F0F9FF]/60"
              >
                Login / Sign Up
              </Link>
            )}
          </Container>
        </nav>
      ) : null}
    </header>
  );
}
