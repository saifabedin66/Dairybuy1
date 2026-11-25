import { PolicyPage } from "@/components/content/PolicyPage";

export default function TermsPage() {
  return <PolicyPage title="Terms & Conditions" intro="These draft terms describe the intended Dairybuy customer ordering relationship and must be approved by the owner and legal adviser before being treated as binding terms." sections={[
    { heading: "Service and availability", body: "Dairybuy is a centrally managed dairy delivery service. Products, vendors, prices and serviceable areas are subject to live catalogue, inventory and serviceability confirmation at checkout." },
    { heading: "Orders and prices", body: "The server-side cart and checkout validation determine the payable amount. A displayed catalogue price or cart is not an order confirmation; an order is accepted only after the existing order service confirms it." },
    { heading: "Customer accounts", body: "Customers must provide accurate contact and delivery information and protect access to their accounts. Customer order and account information is protected by authentication and ownership checks." },
    { heading: "Payment and cancellation", body: "Cash on Delivery is the currently supported checkout method. Cancellation availability is determined by order status and the configured delivery-slot rules." },
    { heading: "Legal details", body: "Legal entity identity, governing law, dispute process, effective date and official contact details require owner and legal approval." },
  ]} />;
}
