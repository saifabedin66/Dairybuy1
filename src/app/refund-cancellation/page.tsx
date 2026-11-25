import { PolicyPage } from "@/components/content/PolicyPage";

export default function RefundCancellationPage() {
  return <PolicyPage title="Refund & Cancellation Policy" intro="Dairybuy's order cancellation and refund rules follow the active backend configuration and the status of the specific order." sections={[
    { heading: "Order cancellation", body: "Cancellation availability is checked against the order status, payment method and configured delivery-slot cancellation deadline. Use the cancellation option shown on an eligible order; a request is not accepted merely because a button is visible." },
    { heading: "Refunds", body: "Any applicable refund amount, eligibility and processing timeline must be confirmed against the order record and approved operational policy. The owner must approve the published refund processing commitment before it is stated as a guarantee." },
    { heading: "How to request help", body: "Keep the order number and contact Dairybuy through the official support channel once that channel has been confirmed and published." },
  ]} />;
}
