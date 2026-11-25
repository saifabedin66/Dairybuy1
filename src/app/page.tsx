import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { ArrowRight, Milk, ShieldCheck, Truck } from "lucide-react";
import { Container } from "@/components/brand/Container";
import { FeaturedCatalogue } from "@/components/catalogue/FeaturedCatalogue";
import { ProductCard } from "@/components/catalogue/ProductCard";
import { DeliveryInfo } from "@/components/delivery/DeliveryInfo";
import { FaqAccordion } from "@/components/home/FaqAccordion";
import { HeroCarousel } from "@/components/home/HeroCarousel";
import { HomeMilkConfigurator } from "@/components/milk/HomeMilkConfigurator";
import { FirstOrderOfferBanner } from "@/components/home/FirstOrderOfferBanner";
import { SubscriptionBanner } from "@/components/home/SubscriptionBanner";
import { buttonClasses } from "@/components/ui/button";
import { deliveryFeeLabel } from "@/lib/business";
import { loadStorefrontHomeData } from "@/lib/services/storefront-server";

export const dynamic = "force-dynamic";

type DiscoveryCategory = {
  id: string;
  name: string;
  image: string | StaticImageData;
  href: string;
  surface: string;
  check: (productIds: Set<string>, categories: Set<string>) => boolean;
};

const DISCOVERY_CATEGORIES: readonly DiscoveryCategory[] = [
  {
    id: "cow-milk",
    name: "Cow Milk",
    image: "/images/Cow_milk.webp",
    href: "/#milk-configurator",
    surface: "bg-[#F0F9FF]",
    check: (_ids, categories) => categories.has("milk"),
  },
  {
    id: "buffalo-milk",
    name: "Buffalo Milk",
    image: "/images/Buffalo_milk.webp",
    href: "/#milk-configurator",
    surface: "bg-[#FFF5F8]",
    check: (_ids, categories) => categories.has("milk"),
  },
  {
    id: "fresh-milk",
    name: "Fresh Milk",
    image: "/images/Fresh_milk.webp",
    href: "/milk",
    surface: "bg-[#F0F9FF]",
    check: (_ids, categories) => categories.has("milk"),
  },
  {
    id: "canteen-milk",
    name: "Canteen Milk",
    image: "/images/Canteen_milk.webp",
    href: "/products?category=canteen-milk",
    surface: "bg-[#FFF5F8]",
    check: (_ids, categories) => categories.has("canteen-milk"),
  },
  {
    id: "curd",
    name: "Fresh Curd",
    image: "/images/Curd.webp",
    href: "/products?category=doi",
    surface: "bg-[#F0F9FF]",
    check: (ids) => ids.has("doi-tok") || ids.has("doi-misti"),
  },
  {
    id: "curd-tok-doi",
    name: "Curd & Tok Doi",
    image: "/images/Tok_doi.webp",
    href: "/products?category=doi",
    surface: "bg-[#FFF5F8]",
    check: (ids) => ids.has("doi-tok"),
  },
  {
    id: "misti-doi",
    name: "Misti Doi",
    image: "/images/Misti_doi.webp",
    href: "/products?category=doi",
    surface: "bg-[#F0F9FF]",
    check: (ids) => ids.has("doi-misti"),
  },
  {
    id: "pure-ghee",
    name: "Pure Ghee",
    image: "/images/Ghee.webp",
    href: "/products?category=ghee",
    surface: "bg-[#FFF5F8]",
    check: (_ids, categories) => categories.has("ghee"),
  },
  {
    id: "butter",
    name: "Butter",
    image: "/images/Butter.webp",
    href: "/products?category=butter",
    surface: "bg-[#FFF5F8]",
    check: (_ids, categories) => categories.has("butter"),
  },
  {
    id: "table-butter",
    name: "Table Butter",
    image: "/images/Table_butter.webp",
    href: "/products?category=butter",
    surface: "bg-[#F0F9FF]",
    check: (_ids, categories) => categories.has("butter"),
  },
  {
    id: "cheese",
    name: "Cheese",
    image: "/images/Cheese.webp",
    href: "/products?category=cheese",
    surface: "bg-[#F0F9FF]",
    check: (_ids, categories) => categories.has("cheese"),
  },
  {
    id: "firni-sweets",
    name: "Firni & Sweets",
    image: "/images/Firni_sweets.webp",
    href: "/products?category=doi",
    surface: "bg-[#FFF5F8]",
    check: (ids) => ids.has("sweet-firni"),
  },
];

const WHY_DAIRYBUY_POINTS = [
  {
    icon: Milk,
    title: "Vetted local milk sourcing",
    description:
      "Daily cow and buffalo milk collected directly from approved local dairy centres.",
  },
  {
    icon: ShieldCheck,
    title: "Centrally managed product catalogue",
    description:
      "Consistent quality standards, server-verified pricing, and packed hygiene across every staple.",
  },
  {
    icon: Truck,
    title: "Convenient Kolkata delivery",
    description:
      "Morning and evening delivery windows right to your doorstep with easy Cash on Delivery.",
  },
] as const;

export default async function Home() {
  const { catalogue, milkVendors, canteenVendor } = await loadStorefrontHomeData();
  const products = catalogue.products;
  const activeProductIds = new Set(products.map((product) => product.id));
  const activeCategories = new Set(products.map((product) => product.category));

  const visibleCategories = DISCOVERY_CATEGORIES.filter((item) =>
    item.check(activeProductIds, activeCategories),
  );

  const freshMilkProducts = products.filter((product) =>
    product.category === "milk" || product.category === "canteen-milk",
  );
  const everydayDairyProducts = products.filter((product) =>
    ["doi", "ghee", "butter", "cheese"].includes(product.category),
  );

  const bengaliFavourites = ["doi-misti", "doi-tok", "sweet-firni", "ghee-red-cow"]
    .map((id) => products.find((product) => product.id === id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const breakfastEssentials = [
    "butter-amul",
    "butter-delicious",
    "cheese-amul-slices",
    "milk-cow",
  ]
    .map((id) => products.find((product) => product.id === id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <main className="db-page">
      {/* 1. Compact delivery announcement strip */}
      <div className="border-b border-[#FBCFE8] bg-[#FFF5F8] py-1.5 text-center text-xs font-medium text-[#9D174D]">
        <Container>
          <span>
            Kolkata Morning &amp; Evening Delivery · Delivery fee:{" "}
            <strong className="font-semibold">{deliveryFeeLabel()}</strong> · Cash on Delivery
          </span>
        </Container>
      </div>

      {/* 4. Premium 3D Dairy Hero */}
      <HeroCarousel />

      {/* 5. Category Discovery Grid */}
      {visibleCategories.length > 0 ? (
        <section aria-labelledby="category-discovery-heading" className="py-10 sm:py-14">
          <Container>
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
                  Shop by Category
                </p>
                <h2 id="category-discovery-heading" className="mt-1.5 text-[#141923]">
                  Fresh dairy &amp; Bengali favourites
                </h2>
              </div>
              <Link
                href="/products"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0284C7] no-underline hover:underline"
              >
                <span>View full catalogue</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div
              className="mt-6 flex snap-x snap-mandatory scroll-smooth gap-3.5 overflow-x-auto overscroll-x-contain pb-3 sm:gap-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              role="region" tabIndex={0} aria-label="Shop categories"
            >
              {visibleCategories.map((category) => (
                <Link
                  key={category.id}
                  href={category.href}
                  className="group flex w-[42%] shrink-0 snap-start flex-col rounded-2xl border border-[#E2E8F0] bg-white p-2.5 no-underline transition-all duration-150 hover:border-[#0284C7] hover:shadow-soft sm:w-[23%] sm:p-3 lg:w-[18%]"
                >
                  <div className={`overflow-hidden rounded-xl ${category.surface}`}>
                    <Image
                      src={category.image}
                      alt={category.name}
                      width={480}
                      height={480}
                      sizes="(min-width: 1024px) 22vw, (min-width: 640px) 24vw, 46vw"
                      className="aspect-square w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <h3 className="mt-2.5 text-center font-heading text-sm font-semibold text-[#141923] sm:text-base">
                    {category.name}
                  </h3>
                </Link>
              ))}
            </div>
          </Container>
        </section>
      ) : null}

      {/* 6. Featured Real Products */}
      <section
        id="products"
        aria-labelledby="featured-products-heading"
        className="border-y border-[#E2E8F0] bg-[#F0F9FF]/55 py-10 sm:py-14"
      >
        <Container>
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
                Live Catalogue
              </p>
              <h2 id="featured-products-heading" className="mt-1.5 text-[#141923]">
                Fresh picks from the catalogue
              </h2>
              <p className="mt-1.5 text-sm text-[#4D596B] sm:text-base">
                Pick pack sizes directly and add verified dairy staples to your bag.
              </p>
            </div>
            <Link
              href="/products"
              className={buttonClasses("primary", "self-start text-white no-underline sm:self-auto")}
            >
              <span>Browse All Products</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <FeaturedCatalogue
            initialProducts={products}
            milkHref="/#milk-configurator"
          />
        </Container>
      </section>

      <FirstOrderOfferBanner />
      <SubscriptionBanner />

      {/* 7. Integrated Milk Shopping Configurator */}
      <section
        id="milk-configurator"
        aria-labelledby="milk-configurator-heading"
        className="bg-white py-10 sm:py-14"
      >
        <Container>
          <div className="mb-6 max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-[#9D174D] uppercase">
              Fresh Milk Configurator
            </p>
            <h2 id="milk-configurator-heading" className="mt-1.5 text-[#141923]">
              Order cow, buffalo, or canteen milk
            </h2>
            <p className="mt-1.5 text-sm text-[#4D596B] sm:text-base">
              Select milk type, delivery volume (500 ml to 10 L), and approved vendor for live pricing.
            </p>
          </div>

          <HomeMilkConfigurator
            milkVendors={milkVendors}
            canteenVendor={canteenVendor}
          />
        </Container>
      </section>

      {freshMilkProducts.length > 0 ? (
        <section aria-labelledby="fresh-milk-products-heading" className="border-t border-[#E2E8F0] bg-white py-10 sm:py-14">
          <Container>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">Fresh Milk</p>
                <h2 id="fresh-milk-products-heading" className="mt-1.5 text-[#141923]">Choose your everyday milk</h2>
              </div>
              <Link href="/milk" className="text-sm font-semibold text-[#0284C7] no-underline hover:underline">Compare milk options <ArrowRight className="inline h-4 w-4" aria-hidden="true" /></Link>
            </div>
            <div className="mt-6 flex snap-x snap-mandatory scroll-smooth gap-3.5 overflow-x-auto overscroll-x-contain pb-3 sm:gap-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="region" tabIndex={0} aria-label="Fresh milk products">
              {freshMilkProducts.map((product) => (
                <div key={product.id} className="w-[58%] shrink-0 snap-start sm:w-[32%] lg:w-[24%]">
                  <ProductCard product={product} milkHref="/#milk-configurator" />
                </div>
              ))}
            </div>
          </Container>
        </section>
      ) : null}
      {/* 8. Bengali Dairy Favourites */}
      {bengaliFavourites.length > 0 ? (
        <section
          id="bengali-favourites"
          aria-labelledby="bengali-favourites-heading"
          className="border-t border-[#E2E8F0] bg-[#FFF5F8]/65 py-10 sm:py-14"
        >
          <Container>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#9D174D] uppercase">
                  Bengali Dairy Favourites
                </p>
                <h2 id="bengali-favourites-heading" className="mt-1.5 text-[#141923]">
                  Traditional Kolkata classics
                </h2>
              </div>
              <Link
                href="/products?category=doi"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#9D174D] no-underline hover:underline"
              >
                <span>Shop all Bengali classics</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-6 flex snap-x snap-mandatory scroll-smooth gap-3.5 overflow-x-auto overscroll-x-contain pb-3 sm:gap-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="region" tabIndex={0} aria-label="Bengali dairy favourites">
              {bengaliFavourites.map((product) => (
                <div key={product.id} className="w-[58%] shrink-0 snap-start sm:w-[32%] lg:w-[24%]">
                  <ProductCard product={product} />
                </div>
              ))}
            </div>
          </Container>
        </section>
      ) : null}

      {/* 9. Breakfast Essentials */}
      {breakfastEssentials.length > 0 ? (
        <section
          id="breakfast-essentials"
          aria-labelledby="breakfast-essentials-heading"
          className="border-t border-[#E2E8F0] bg-white py-10 sm:py-14"
        >
          <Container>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
                  Breakfast Essentials
                </p>
                <h2 id="breakfast-essentials-heading" className="mt-1.5 text-[#141923]">
                  Start the table with butter, cheese &amp; fresh milk
                </h2>
              </div>
              <Link
                href="/products?category=butter"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0284C7] no-underline hover:underline"
              >
                <span>Explore butter &amp; cheese</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-6 flex snap-x snap-mandatory scroll-smooth gap-3.5 overflow-x-auto overscroll-x-contain pb-3 sm:gap-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="region" tabIndex={0} aria-label="Breakfast essentials">
              {breakfastEssentials.map((product) => (
                <div key={product.id} className="w-[58%] shrink-0 snap-start sm:w-[32%] lg:w-[24%]">
                  <ProductCard product={product} milkHref="/#milk-configurator" />
                </div>
              ))}
            </div>
          </Container>
        </section>
      ) : null}

      {everydayDairyProducts.length > 0 ? (
        <section aria-labelledby="everyday-dairy-heading" className="border-t border-[#E2E8F0] bg-[#F0F9FF]/55 py-10 sm:py-14">
          <Container>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">Everyday Dairy</p>
                <h2 id="everyday-dairy-heading" className="mt-1.5 text-[#141923]">Daily kitchen essentials</h2>
              </div>
              <Link href="/products" className="text-sm font-semibold text-[#0284C7] no-underline hover:underline">Shop all essentials <ArrowRight className="inline h-4 w-4" aria-hidden="true" /></Link>
            </div>
            <div className="mt-6 flex snap-x snap-mandatory scroll-smooth gap-3.5 overflow-x-auto overscroll-x-contain pb-3 sm:gap-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="region" tabIndex={0} aria-label="Everyday dairy products">
              {everydayDairyProducts.map((product) => (
                <div key={product.id} className="w-[58%] shrink-0 snap-start sm:w-[32%] lg:w-[24%]">
                  <ProductCard product={product} />
                </div>
              ))}
            </div>
          </Container>
        </section>
      ) : null}
      {/* 10. Subscription discovery: plans are informational until customer subscription APIs are implemented. */}
      <section
        aria-labelledby="subscription-discovery-heading"
        className="border-t border-[#E2E8F0] bg-[#F0F9FF]/70 py-8 sm:py-12"
      >
        <Container>
          <div className="grid overflow-hidden rounded-3xl border border-[#FBCFE8] bg-white md:grid-cols-[0.9fr_1.1fr]">
            <div className="relative min-h-52 overflow-hidden bg-gradient-to-br from-[#F0F9FF] to-[#FFF5F8] p-5 sm:min-h-64 sm:p-7">
              <Image
                src="/images/Canteen_milk.webp"
                alt="Fresh milk bottle for everyday scheduled delivery"
                fill
                sizes="(min-width: 768px) 42vw, 100vw"
                className="object-contain p-5 sm:p-7"
              />
              <span className="absolute bottom-4 left-4 rounded-full bg-white/90 px-3 py-1.5 text-xs font-bold text-[#0369A1]">
                DAILY FRESHNESS
              </span>
            </div>
            <div className="flex flex-col items-start justify-center p-6 sm:p-9">
              <p className="text-xs font-bold tracking-wider text-[#9D174D] uppercase">
                Flexible delivery
              </p>
              <h2 id="subscription-discovery-heading" className="mt-2 text-[#141923]">
                Fresh milk, on your schedule.
              </h2>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-[#4D596B] sm:text-base">
                Make everyday delivery simpler with flexible milk plans.
              </p>
              <Link
                href="/account/subscriptions/new"
                className={buttonClasses("secondary", "mt-5 no-underline")}
              >
                <span>Choose Your Subscription</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <p className="mt-2 text-xs text-[#9D174D]">
                Choose a 7-day or 30-day daily milk plan, select your preferred vendor, delivery address and slot, then review the live quote. Pay per delivery by Cash on Delivery.
              </p>
            </div>
          </div>
        </Container>
      </section>

      {/* 11. Compact Why Dairybuy */}
      <section
        id="how-it-works"
        aria-labelledby="why-dairybuy-heading"
        className="border-t border-[#E2E8F0] bg-white py-10 sm:py-14"
      >
        <Container>
          <div className="max-w-xl">
            <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
              Why Dairybuy
            </p>
            <h2 id="why-dairybuy-heading" className="mt-1.5 text-[#141923]">
              Consistent neighbourhood dairy delivery
            </h2>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-3 sm:gap-5">
            {WHY_DAIRYBUY_POINTS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <article
                  key={pillar.title}
                  className="rounded-2xl border border-[#E2E8F0] bg-[#F0F9FF]/45 p-5"
                >
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#BAE6FD] bg-white text-[#0284C7]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-3.5 font-heading text-base font-bold text-[#141923]">
                    {pillar.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#4D596B]">
                    {pillar.description}
                  </p>
                </article>
              );
            })}
          </div>
        </Container>
      </section>

      {/* 12. Compact Delivery Information & FAQs */}
      <section
        aria-labelledby="delivery-faq-heading"
        className="border-t border-[#E2E8F0] bg-[#F0F9FF]/50 py-10 sm:py-14"
      >
        <Container>
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
                Delivery &amp; Answers
              </p>
              <h2 id="delivery-faq-heading" className="mt-1.5 text-[#141923]">
                Kolkata slots &amp; Cash on Delivery
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#4D596B]">
                Live morning and evening windows across serviceable Kolkata areas with Cash on Delivery at your doorstep.
              </p>
              <DeliveryInfo className="mt-4" />
            </div>

            <div>
              <FaqAccordion />
            </div>
          </div>
        </Container>
      </section>
    </main>
  );
}
