"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { Container } from "@/components/brand/Container";
import { buttonClasses } from "@/components/ui/button";

type HeroScene = {
  id: string;
  desktopImage: string;
  mobileImage: string;
  imageAlt: string;
  eyebrow: string;
  title: string;
  cta: string;
  href: string;
  side: "left" | "right";
  tone: string;
};

const HERO_SCENES: readonly HeroScene[] = [
  { id: "breakfast", desktopImage: "/images/Home-hero-1-desk.webp", mobileImage: "/images/Home-hero-1-mob.webp", imageAlt: "Dairybuy breakfast collection with fresh milk and bakery favourites", eyebrow: "A BETTER START, EVERY DAY", title: "Make mornings delicious.", cta: "Shop breakfast", href: "/products", side: "left", tone: "from-[#FCE4EC]/95 via-[#FCE4EC]/65" },
  { id: "pure-goodness", desktopImage: "/images/Home-hero-2-desk.webp", mobileImage: "/images/Home-hero-2-mob.webp", imageAlt: "Dairybuy dairy favourites including curd, paneer and ghee", eyebrow: "FRESH FROM OUR DAIRY", title: "Goodness in every bite.", cta: "Explore dairy", href: "/products", side: "right", tone: "from-[#E0F2FE]/95 via-[#E0F2FE]/65" },
  { id: "daily-essentials", desktopImage: "/images/Home-hero-3-desk.webp", mobileImage: "/images/Home-hero-3-mob.webp", imageAlt: "Dairybuy daily essentials, packed for doorstep delivery", eyebrow: "YOUR DAILY ESSENTIALS", title: "Freshness, delivered beautifully.", cta: "Shop fresh milk", href: "/#milk-configurator", side: "left", tone: "from-white/95 via-white/65" },
  { id: "dairy-everyday", desktopImage: "/images/Home-hero-4-desk.webp", mobileImage: "/images/Home-hero-4-mob.webp", imageAlt: "Dairybuy fresh dairy favourites for every day", eyebrow: "MADE FOR EVERYDAY", title: "A little more goodness, daily.", cta: "Shop all products", href: "/products", side: "right", tone: "from-[#FCE4EC]/95 via-[#FCE4EC]/65" },
];

export function HeroCarousel() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const activeScene = HERO_SCENES[activeIndex] ?? HERO_SCENES[0]!;

  useEffect(() => {
    if (paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setActiveIndex((current) => (current + 1) % HERO_SCENES.length), 4500);
    return () => window.clearInterval(timer);
  }, [paused]);

  // Warm the next hero asset before a customer taps the carousel. The slide
  // text and controls can update immediately while the image is already cached.
  useEffect(() => {
    const nextScene = HERO_SCENES[(activeIndex + 1) % HERO_SCENES.length];
    if (!nextScene) return;
    const image = new window.Image();
    image.decoding = "async";
    image.src = window.matchMedia("(max-width: 767px)").matches
      ? nextScene.mobileImage
      : nextScene.desktopImage;
  }, [activeIndex]);

  const changeSlide = (direction: -1 | 1) => setActiveIndex((current) => (current + direction + HERO_SCENES.length) % HERO_SCENES.length);

  return (
    <section aria-label="Dairybuy featured collections" className="bg-white" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocusCapture={() => setPaused(true)} onBlurCapture={() => setPaused(false)}>
      <Container className="py-3 sm:py-5">
        <div className="relative isolate min-h-[390px] overflow-hidden rounded-[1.5rem] bg-[#FCE4EC] shadow-soft sm:min-h-0 sm:aspect-[16/6.6] sm:rounded-[2rem]">
          <div key={activeScene.id} className="absolute inset-0 z-10">
            <picture>
              <source media="(max-width: 767px)" srcSet={activeScene.mobileImage} />
              <Image
                src={activeScene.desktopImage}
                alt={activeScene.imageAlt}
                fill
                priority={activeIndex === 0}
                sizes="(min-width: 1024px) 1200px, 100vw"
                className="object-cover object-center"
              />
            </picture>
          </div>
          <div className={`absolute inset-0 z-20 bg-gradient-to-r ${activeScene.tone} to-transparent sm:w-[58%] ${activeScene.side === "right" ? "sm:left-auto sm:right-0 sm:bg-gradient-to-l" : "sm:left-0"}`} />
          <div className={`absolute inset-x-0 bottom-0 z-30 flex min-h-[48%] flex-col justify-end p-5 pb-14 sm:inset-y-0 sm:w-[47%] sm:justify-center sm:p-8 sm:pb-8 lg:p-12 ${activeScene.side === "right" ? "sm:right-0 sm:items-end sm:text-right" : "sm:left-0 sm:items-start sm:text-left"}`}>
            <p className="text-[10px] font-bold tracking-[0.18em] text-[#9D174D] sm:text-xs">{activeScene.eyebrow}</p>
            <h1 className="mt-2 max-w-sm font-heading text-3xl font-extrabold leading-[1.02] tracking-tight text-[#17283D] sm:text-4xl lg:text-5xl">{activeScene.title}</h1>
            <Link href={activeScene.href} className={buttonClasses("primary", "mt-4 inline-flex min-h-11 w-fit items-center gap-2 rounded-full px-5 text-xs font-bold text-white no-underline sm:mt-6 sm:min-h-12 sm:px-6 sm:text-sm")}>
              {activeScene.cta}<ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="absolute bottom-3 right-3 z-40 flex items-center gap-2 sm:bottom-6 sm:right-6">
            <div className="mr-1 flex items-center gap-1.5" role="tablist" aria-label="Choose featured collection">
              {HERO_SCENES.map((scene, index) => <button key={scene.id} type="button" role="tab" aria-selected={index === activeIndex} aria-label={`Show slide ${index + 1}: ${scene.title}`} onClick={() => setActiveIndex(index)} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7] focus-visible:ring-offset-2"><span aria-hidden="true" className={`h-2 rounded-full transition-all ${index === activeIndex ? "w-7 bg-[#17283D]" : "w-2 bg-[#17283D]/40"}`} /></button>)}
            </div>
            <button type="button" onClick={() => changeSlide(-1)} aria-label="Previous slide" className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-[#17283D] shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7] focus-visible:ring-offset-2"><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
            <button type="button" onClick={() => changeSlide(1)} aria-label="Next slide" className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-[#17283D] shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7] focus-visible:ring-offset-2"><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
          </div>
          <span className="sr-only" aria-live="polite">Slide {activeIndex + 1} of {HERO_SCENES.length}</span>
        </div>
      </Container>
    </section>
  );
}
