import Link from "next/link";
import { Container } from "@/components/brand/Container";

type PolicySection = { heading: string; body: string };

export function PolicyPage({ title, intro, sections }: {
  title: string;
  intro: string;
  sections: PolicySection[];
}) {
  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-3xl">
        <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">Dairybuy · Customer information</p>
        <h1 className="mt-2 text-3xl font-bold text-[#141923]">{title}</h1>
        <p className="mt-3 text-base leading-relaxed text-[#4D596B]">{intro}</p>
        <div className="mt-7 space-y-4">
          {sections.map((section) => (
            <section key={section.heading} className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
              <h2 className="text-lg font-bold text-[#141923]">{section.heading}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#4D596B]">{section.body}</p>
            </section>
          ))}
        </div>
        <p className="mt-6 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] p-4 text-xs leading-relaxed text-[#9D174D]">
          Owner review required: business identity, official contact details and any missing legal or operational terms must be confirmed before publication as final policy.
        </p>
        <div className="mt-6 flex flex-wrap gap-4 text-sm font-semibold text-[#0284C7]">
          <Link href="/contact">Contact</Link><Link href="/faq">FAQs</Link><Link href="/about">About Dairybuy</Link>
        </div>
      </Container>
    </main>
  );
}
