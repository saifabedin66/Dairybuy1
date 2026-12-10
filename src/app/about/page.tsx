import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { Container } from "@/components/brand/Container";
import { DeliveryInfo } from "@/components/delivery/DeliveryInfo";
import { buttonClasses } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "About Us — Dairybuy",
  description:
    "Meet Dairybuy: a centrally managed dairy business in Kolkata that collects milk from local vendors and delivers dairy essentials in morning and evening windows.",
  openGraph: {
    title: "About Dairybuy",
    description:
      "A centrally managed dairy business: local milk vendors, Misti Doi, Tok Doi, ghee, butter, cheese and Firni in Kolkata.",
    type: "website",
  },
  alternates: {
    canonical: "/about",
  },
};

const commitments = [
  {
    step: "01. Managed Sourcing",
    title: "Milk collected from local vendors",
    body: "Dairybuy staff collect milk from local vendors. For cow and buffalo milk you can choose the vendor; every other product comes from Dairybuy's own central catalogue.",
  },
  {
    step: "02. Twice-Daily Freshness",
    title: "Morning and evening delivery windows",
    body: "Fresh milk and curd fit naturally around your household routine, with morning breakfast and evening kitchen delivery windows.",
  },
  {
    step: "03. Bengali Dairy Heritage",
    title: "Everyday staples & traditional favourites",
    body: "Alongside daily cow and buffalo milk, we bring Bengali dairy favourites including Misti Doi, Tok Doi, Firni, pure ghee, butter, and cheese.",
  },
  {
    step: "04. Honest Operations",
    title: "Mindful packaging & transparent pricing",
    body: "Clear pricing and dependable neighbourhood routes built for repeat households rather than one-off impulse shipping.",
  },
] as const;

export default function AboutPage() {
  return (
    <main className="db-page">
      <Container as="section" className="py-(--section-y)">
        <div className="grid items-center gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-14">
          <div className="overflow-hidden rounded-3xl border border-[#E2E8F0] bg-[#F0F9FF] p-3">
            <Image
              src="/images/original/hello.jpg"
              alt="Dairybuy delivery team member holding fresh milk bottles"
              width={1024}
              height={1024}
              sizes="(min-width: 1024px) 460px, 100vw"
              priority
              className="aspect-square w-full rounded-2xl bg-white object-cover"
            />
          </div>

          <div>
            <p className="text-xs font-semibold tracking-wider text-[#9D174D] uppercase">
              About Dairybuy · Kolkata
            </p>
            <h1 className="mt-2 text-[#141923]">
              Your local dairy, just a tap away
            </h1>
            <p className="mt-5 text-base leading-relaxed text-[#141923] sm:text-lg">
              Dairybuy started with a straightforward conviction: every Kolkata home deserves fresh, dependable milk and dairy without standing in morning queues or guessing about quality.
            </p>
            <p className="mt-4 text-base leading-relaxed text-[#4D596B]">
              Dairybuy collects buffalo and cow milk from vendors and deliver it to your doorstep in morning and evening window. Dairybuy also brings firni, traditional misti doi, pure ghee, butter and other breakfast items to your table.
            </p>

            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/products"
                className={buttonClasses("primary", "no-underline")}
              >
                Explore Catalogue
              </Link>
              <Link
                href="/milk"
                className={buttonClasses("secondary", "no-underline")}
              >
                Choose Milk Vendor
              </Link>
            </div>
          </div>
        </div>
      </Container>

      <section className="border-y border-[#E2E8F0] bg-[#F0F9FF]/60">
        <Container className="py-(--section-y)">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
              What Guides Us
            </p>
            <h2 className="mt-2 text-[#141923]">
              Built for everyday Kolkata kitchens
            </h2>
          </div>

          <div className="mt-8 grid gap-6 sm:grid-cols-2">
            {commitments.map((item) => (
              <article
                key={item.step}
                className="rounded-2xl border border-[#E2E8F0] bg-white p-6"
              >
                <p className="text-xs font-semibold text-[#0284C7]">
                  {item.step}
                </p>
                <h3 className="mt-2 text-[#141923]">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#4D596B]">
                  {item.body}
                </p>
              </article>
            ))}
          </div>
        </Container>
      </section>

      <Container as="section" id="how-we-work" className="py-(--section-y)">
        <div className="rounded-3xl border border-[#FBCFE8] bg-[#FFF5F8]/65 p-6 sm:p-10">
          <div className="grid items-start gap-8 lg:grid-cols-[1.2fr_0.8fr]">
            <div>
              <p className="text-xs font-semibold tracking-wider text-[#9D174D] uppercase">
                How Dairybuy Is Run
              </p>
              <h2 className="mt-2 text-[#141923]">
                One business, managed end to end
              </h2>
              <p className="mt-3 max-w-xl text-base leading-relaxed text-[#4D596B]">
                Dairybuy is a single, centrally managed dairy business. Our staff collect milk from local vendors and manage orders and delivery.
              </p>
              <ul className="mt-5 max-w-xl space-y-2.5 text-sm leading-relaxed text-[#141923]">
                {[
                  "Cow and buffalo milk is the only category with vendor selection.",
                  "All other products come from Dairybuy's central catalogue, with no vendor choice.",
                  "Canteen milk is a separate single-vendor arrangement.",
                ].map((point) => (
                  <li key={point} className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#0284C7]"
                      aria-hidden="true"
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>

            <DeliveryInfo />
          </div>
        </div>
      </Container>
    </main>
  );
}
