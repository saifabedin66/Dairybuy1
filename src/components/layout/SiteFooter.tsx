import Link from "next/link";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Container } from "@/components/brand/Container";
import { DeliveryInfo } from "@/components/delivery/DeliveryInfo";

const exploreLinks = [
  { label: "Home", href: "/" },
  { label: "Product Catalogue", href: "/products" },
  { label: "Milk Options", href: "/milk" },
  { label: "About Dairybuy", href: "/about" },
  { label: "Contact Us", href: "/contact" },
  { label: "FAQs", href: "/faq" },
] as const;

const accountLinks = [
  { label: "My Account", href: "/account" },
  { label: "Order History", href: "/account/orders" },
  { label: "Checkout", href: "/checkout" },
  { label: "My Subscriptions", href: "/account/subscriptions" },
  { label: "How Dairybuy Works", href: "/about#how-we-work" },
] as const;

export function SiteFooter() {
  return (
    <footer className="border-t border-[#E2E8F0] bg-[#141923] text-white">
      <Container className="py-12 sm:py-16">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
          <div>
            <Link href="/" className="inline-block no-underline">
              <BrandLogo tone="inverse" />
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/80">
              Fresh cow and buffalo milk, Bengali dairy favourites, and everyday breakfast essentials — centrally sourced and delivered by Dairybuy across Kolkata.
            </p>
            <p className="mt-4 text-xs font-medium text-[#FBCFE8]">
              Kolkata, West Bengal
            </p>
          </div>

          <div>
            <h2 className="font-heading text-sm font-semibold tracking-wide text-white">
              Shop
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {exploreLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-white/75 no-underline transition-colors hover:text-[#BAE6FD]"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="font-heading text-sm font-semibold tracking-wide text-white">
              Customer
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {accountLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-white/75 no-underline transition-colors hover:text-[#BAE6FD]"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="font-heading text-sm font-semibold tracking-wide text-white">
              Delivery Timings
            </h2>
            <DeliveryInfo tone="inverse" className="mt-4" />
          </div>
        </div>

        <nav aria-label="Legal policies" className="mt-8 flex flex-wrap gap-x-5 gap-y-2 border-t border-white/15 pt-6 text-xs text-white/70">
          <Link href="/privacy-policy" className="hover:text-[#BAE6FD]">Privacy Policy</Link>
          <Link href="/terms-and-conditions" className="hover:text-[#BAE6FD]">Terms &amp; Conditions</Link>
          <Link href="/refund-cancellation-policy" className="hover:text-[#BAE6FD]">Refund &amp; Cancellation</Link>
          <Link href="/shipping-delivery-policy" className="hover:text-[#BAE6FD]">Shipping &amp; Delivery</Link>
        </nav>
        <div className="mt-6 flex flex-col justify-between gap-3 border-t border-white/15 pt-6 text-xs text-white/70 sm:flex-row sm:items-center">
          <p>&copy; {new Date().getFullYear()} Dairybuy. Freshness delivered.</p>
          <p>Fresh &amp; honest neighbourhood dairy for Kolkata homes.</p>
        </div>
      </Container>
    </footer>
  );
}
