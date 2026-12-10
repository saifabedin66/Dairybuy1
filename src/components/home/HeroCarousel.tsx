"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Container } from "@/components/brand/Container";

type HeroScene = {
  id: string;
  desktopImage: string;
  mobileImage: string;
  imageAlt: string;
};

const HERO_SCENES: readonly HeroScene[] = [
  { id: "breakfast", desktopImage: "/images/Home-hero-1-desk.webp", mobileImage: "/images/Home-hero-1-mob.webp", imageAlt: "Dairybuy breakfast collection with fresh milk and bakery favourites" },
  { id: "pure-goodness", desktopImage: "/images/Home-hero-2-desk.webp", mobileImage: "/images/Home-hero-2-mob.webp", imageAlt: "Dairybuy dairy favourites including curd, paneer and ghee" },
  { id: "daily-essentials", desktopImage: "/images/Home-hero-3-desk.webp", mobileImage: "/images/Home-hero-3-mob.webp", imageAlt: "Dairybuy daily essentials, packed for doorstep delivery" },
  { id: "dairy-everyday", desktopImage: "/images/Home-hero-4-desk.webp", mobileImage: "/images/Home-hero-4-mob.webp", imageAlt: "Dairybuy fresh dairy favourites for every day" },
];

export function HeroCarousel() {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % HERO_SCENES.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section aria-label="Dairybuy featured collections" className="bg-white">
      <Container className="py-3 sm:py-5">
        <div
          className="relative isolate aspect-[4/5] overflow-hidden rounded-[1.5rem] bg-[#FCE4EC] shadow-soft sm:aspect-[16/6.6] sm:rounded-[2rem]"
          data-testid="hero-image-carousel"
          data-active-slide={activeIndex}
        >
          {HERO_SCENES.map((scene, index) => {
            const isActive = index === activeIndex;
            return (
              <div
                key={scene.id}
                aria-hidden={!isActive}
                className="absolute inset-0 transition-opacity duration-1000 ease-in-out motion-reduce:transition-none"
                style={{ opacity: isActive ? 1 : 0, zIndex: isActive ? 2 : 1 }}
              >
                <picture>
                  <source media="(max-width: 767px)" srcSet={scene.mobileImage} />
                  <Image
                    src={scene.desktopImage}
                    alt={isActive ? scene.imageAlt : ""}
                    fill
                    priority={index === 0}
                    sizes="(min-width: 1024px) 1200px, 100vw"
                    className="object-cover object-center"
                  />
                </picture>
                <Link
                  href="/products"
                  tabIndex={isActive ? 0 : -1}
                  aria-label={`Shop now: ${scene.imageAlt}`}
                  className="absolute right-4 bottom-4 z-10 inline-flex min-h-11 items-center gap-2 rounded-full border border-white/80 bg-[#0284C7] px-4 py-2.5 text-sm font-bold text-white no-underline shadow-lg transition-colors hover:bg-[#0369A1] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white sm:right-7 sm:bottom-7 sm:px-5"
                >
                  <span>Shop Now</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            );
          })}
          <span className="sr-only" aria-live="polite">
            Featured image {activeIndex + 1} of {HERO_SCENES.length}
          </span>
        </div>
      </Container>
    </section>
  );
}
