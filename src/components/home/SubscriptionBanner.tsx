import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/brand/Container";

export function SubscriptionBanner() {
  return (
    <section aria-label="Dairybuy milk subscription plans" className="bg-white py-6 sm:py-10">
      <Container>
        <Link
          href="/account/subscriptions/new"
          className="group relative block overflow-hidden rounded-2xl outline-none ring-offset-2 focus-visible:ring-2 focus-visible:ring-[#0284C7]"
          aria-label="Explore Dairybuy 7-day and 30-day milk subscription plans"
        >
          <Image
            src="/images/banners/Subscription_banner.webp"
            alt="Subscribe today for freshness every day. Get 60 rupees off on the 30-day plan."
            width={1536}
            height={1024}
            sizes="(min-width: 1200px) 1152px, 100vw"
            className="h-auto w-full transition-transform duration-300 group-hover:scale-[1.01]"
            priority={false}
          />
          <span className="absolute bottom-3 right-3 rounded-full bg-white/95 px-4 py-2 text-xs font-bold text-[#172B4D] shadow-sm sm:bottom-5 sm:right-5 sm:text-sm">
            Explore Plans
          </span>
        </Link>
      </Container>
    </section>
  );
}
