import { OwnerReviewPage } from "@/components/content/OwnerReviewPage";

export default function ContactPage() {
  return <OwnerReviewPage
    title="Contact Dairybuy"
    intro="We are preparing the official customer support details for Dairybuy."
    sections={[
      { heading: "Customer support", body: "Official support phone number, email address, operating hours and escalation contact are pending owner confirmation. No contact details are published until verified." },
      { heading: "Service area", body: "Dairybuy is preparing its customer support and service information for its active Kolkata delivery areas." },
    ]}
  />;
}
