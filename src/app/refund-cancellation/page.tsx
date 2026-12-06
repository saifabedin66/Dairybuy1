import { PolicyPage } from "@/components/content/PolicyPage";

export default function RefundCancellationPage() {
  return <PolicyPage
    title="Refund & Cancellation Policy"
    intro="Subscription packages are paid in full at the first delivery. Eligible cancellations are calculated using the amount allocated to each delivery in the original package; refunds are credited to the Dairybuy wallet only after Primary Admin approval."
    sections={[
      {
        heading: "Subscription package payment",
        body: "For a 7-day or 30-day subscription, the full package amount, including any applicable discount, is collected once at the first delivery through cash on delivery. The package amount is divided across its scheduled delivery days using fixed paise-level allocations. No separate subscription payment is due on each later delivery.",
      },
      {
        heading: "Cancel an individual delivery",
        body: "A customer may cancel an eligible scheduled delivery before the cancellation deadline configured for that delivery slot. The cancelled day's delivery will not be sent. That day's original package allocation becomes eligible for a refund request; later scheduled deliveries remain active. For example, cancelling Day 4 before its cutoff makes Day 4's allocation eligible, while Day 5 remains scheduled.",
      },
      {
        heading: "Cancel the full subscription",
        body: "When an eligible full subscription cancellation is accepted, the remaining undelivered days become eligible for a refund request. Amounts allocated to deliveries already completed are not refundable under this cancellation policy. Deliveries that are already assigned or out for delivery may need to be resolved before cancellation is accepted.",
      },
      {
        heading: "Refund approval and Dairybuy wallet",
        body: "The customer may request a full or partial refund up to the eligible amount from the package amount already collected. The Primary Admin reviews each request. A refund is not credited until it is approved and the wallet transaction is completed. Approved refunds are credited to the customer's Dairybuy wallet, are non-withdrawable, and can be used only toward future Dairybuy orders. Cash, bank, UPI and payment-gateway withdrawals or refunds are not available under this policy.",
      },
      {
        heading: "Refund status and support",
        body: "A cancellation or skipped delivery does not by itself mean a refund has been approved. Customers can check the refund request and wallet credit status in their account. Keep the subscription number when contacting Dairybuy through the official support channel.",
      },
    ]}
  />;
}
