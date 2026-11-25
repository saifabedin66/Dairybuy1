import { PolicyPage } from "@/components/content/PolicyPage";

export default function PrivacyPolicyPage() {
  return <PolicyPage title="Privacy Policy" intro="This draft describes the main categories of customer information Dairybuy uses to operate the online store. The final notice requires owner and legal review of retention, data rights, processors and statutory disclosures." sections={[
    { heading: "Information we collect", body: "Dairybuy may process account and contact details, saved delivery addresses, cart and order information, payment method, delivery preferences and customer support communications needed to provide the service." },
    { heading: "How information is used", body: "Information is used to manage customer accounts, validate serviceability, calculate verified prices, process orders, coordinate delivery, provide support, prevent misuse and meet applicable legal obligations." },
    { heading: "Service providers and payments", body: "Infrastructure and service providers may process information required to operate the website. Online payment gateways are not included in the current launch scope." },
    { heading: "Retention, security and requests", body: "Access controls and reasonable safeguards should protect customer information. Retention periods, customer request process, grievance contact and the effective date must be confirmed before publication." },
  ]} />;
}
