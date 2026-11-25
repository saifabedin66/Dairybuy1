import { OwnerReviewPage } from "@/components/content/OwnerReviewPage";

export default function SubscriptionTermsPage() {
  return <OwnerReviewPage
    title="Subscription Terms"
    intro="Subscription records exist in the database schema, but customer enrolment and lifecycle actions are not exposed by the current customer API."
    sections={[
      { heading: "Plans and pricing", body: "Seven-day and thirty-day plan pricing must be verified against active vendor pricing and subscription pricing rules before enrolment is enabled." },
      { heading: "Delivery preferences", body: "Start dates, delivery slots, address changes, skips, pauses, resumes and vendor changes require supported server-side operations before they can be offered to customers." },
      { heading: "Payments and cancellation", body: "Subscription payment, renewal, cancellation, refunds and applicable terms require owner approval and a verified backend implementation." },
    ]}
  />;
}
