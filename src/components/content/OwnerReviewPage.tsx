import { Container } from "@/components/brand/Container";

type OwnerReviewPageProps = {
  title: string;
  intro: string;
  sections: Array<{ heading: string; body: string }>;
};

export function OwnerReviewPage({ title, intro, sections }: OwnerReviewPageProps) {
  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-3xl">
        <section className="rounded-3xl border border-[#BAE6FD] bg-[#F0F9FF]/70 p-6 sm:p-9">
          <p className="text-xs font-semibold tracking-wider text-[#9D174D] uppercase">Dairybuy · Owner review required</p>
          <h1 className="mt-2 text-3xl font-bold text-[#141923]">{title}</h1>
          <p className="mt-3 text-sm leading-relaxed text-[#4D596B] sm:text-base">{intro}</p>
          <div className="mt-5 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] p-4 text-sm leading-relaxed text-[#9D174D]">
            This page is a publication-safe placeholder. Final legal wording and any operational commitments must be approved by the Dairybuy owner before being treated as active policy.
          </div>
        </section>
        <div className="mt-6 space-y-4">
          {sections.map((section) => (
            <section key={section.heading} className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
              <h2 className="font-bold text-[#141923]">{section.heading}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#4D596B]">{section.body}</p>
            </section>
          ))}
        </div>
      </Container>
    </main>
  );
}
