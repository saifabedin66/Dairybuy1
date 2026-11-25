"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { deliveryFeeLabel } from "@/lib/business";

const FAQ_ITEMS = [
  {
    id: "sourcing",
    question: "How does Dairybuy source daily cow and buffalo milk?",
    answer:
      "Dairybuy is a single, centrally managed dairy business. Our staff collect fresh cow and buffalo milk from approved local vendors. You can choose your preferred vendor on the Milk page, while every other dairy item comes from Dairybuy's own central catalogue.",
  },
  {
    id: "volumes",
    question: "What milk volumes can I order per delivery?",
    answer:
      "Approved cow and buffalo milk vendors — as well as our separate Canteen Milk Centre — support deliveries from 500 ml up to 10 L in 500 ml steps.",
  },
  {
    id: "delivery-pricing",
    question: "Are there any extra delivery fees at checkout?",
    answer: `Delivery fees are ${deliveryFeeLabel().toLowerCase()}. Every product price shown on the storefront already reflects its final per-pack rate with no hidden fee surprises at checkout.`,
  },
  {
    id: "slots-cancellation",
    question: "When are morning and evening deliveries scheduled?",
    answer:
      "Active delivery windows, order cutoffs, and cancellation deadlines are read directly from our live schedule shown in the Delivery Timings panel and during checkout. Orders can be cancelled before the slot's cutoff deadline.",
  },
  {
    id: "payment",
    question: "How do I pay for my Dairybuy order?",
    answer:
      "Cash on Delivery (COD) is enabled for verified Kolkata service areas. Simply choose your saved delivery address, select an available window, review the server-verified total, and pay cash to our delivery team at your doorstep.",
  },
] as const;

export function FaqAccordion() {
  const [openId, setOpenId] = useState<string>(FAQ_ITEMS[0].id);

  return (
    <div className="divide-y divide-[#E2E8F0] rounded-2xl border border-[#E2E8F0] bg-white">
      {FAQ_ITEMS.map((item) => {
        const isOpen = openId === item.id;
        return (
          <div key={item.id}>
            <h3>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`faq-panel-${item.id}`}
                onClick={() => setOpenId(isOpen ? "" : item.id)}
                className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-4 text-left font-heading text-base font-semibold text-[#141923] transition-colors hover:bg-[#F0F9FF]/50"
              >
                <span>{item.question}</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[#0284C7] transition-transform duration-200 ${
                    isOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>
            </h3>
            {isOpen ? (
              <div
                id={`faq-panel-${item.id}`}
                className="px-5 pb-5 text-sm leading-relaxed text-[#4D596B]"
              >
                {item.answer}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
