import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Container } from "@/components/brand/Container";
import { MilkVendorSelector } from "@/components/milk/MilkVendorSelector";

export const metadata: Metadata = {
  title: "Fresh Milk Vendors — Dairybuy",
  description:
    "Cow and buffalo milk from local Dairybuy vendors in 500 ml to 10 L delivery quantities.",
  openGraph: {
    title: "Fresh Milk Vendors — Dairybuy",
    description:
      "Cow and buffalo milk from local Dairybuy vendors, plus separate Canteen Milk Centre pricing.",
    type: "website",
  },
  alternates: {
    canonical: "/milk",
  },
};

export default function MilkPage() {
  return (
    <main className="db-page">
      <Container as="section" className="py-(--section-y)">
        <Link
          href="/products"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0284C7] no-underline hover:underline"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Back to Product Catalogue</span>
        </Link>

        <div className="mt-5 flex flex-col gap-5 rounded-3xl border border-[#BAE6FD] bg-[#F0F9FF] p-6 sm:flex-row sm:items-center sm:p-9">
          <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white p-1.5">
            <Image
              src="/images/products/milk.jpg"
              alt="Bottle of fresh milk"
              width={160}
              height={160}
              priority
              className="h-full w-full rounded-xl object-cover"
            />
          </div>

          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-[#9D174D] uppercase">
              Cow, Buffalo &amp; Canteen Milk · 500 ml to 10 L
            </p>
            <h1 className="mt-1 text-[#141923]">Choose Your Milk Vendor</h1>
            <p className="mt-2 text-base text-[#4D596B]">
              Cow and buffalo milk comes from local Dairybuy vendors in flexible 500 ml to 10 L quantities per delivery. Canteen Milk Centre operates as a separate single-vendor option below.
            </p>
            <Link href="/account/subscriptions/new" className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-[#141923] px-4 py-2.5 text-sm font-semibold text-white no-underline hover:bg-[#273244]">
              Build a 7 / 30-day subscription
            </Link>
          </div>
        </div>

        <div className="mt-8">
          <MilkVendorSelector />
        </div>
      </Container>
    </main>
  );
}
