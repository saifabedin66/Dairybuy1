import { PolicyPage } from "@/components/content/PolicyPage";

export default function FaqPage() {
  return <PolicyPage title="Frequently Asked Questions" intro="Quick answers about shopping with Dairybuy. Availability and checkout validation always use the current service configuration." sections={[
    { heading: "Where does Dairybuy deliver?", body: "Dairybuy serves selected Kolkata delivery areas. Enter your address on the website to check whether delivery is available for your location." },
    { heading: "Can I choose my milk vendor?", body: "Cow and buffalo milk may offer eligible vendor choices. Canteen Milk follows its configured single-vendor option. Other dairy products do not use vendor selection." },
    { heading: "Which payment methods are available?", body: "Cash on Delivery is the currently supported checkout method. Online payment gateways are not included in this launch scope." },
    { heading: "How do I track an order?", body: "Sign in and open My Orders to review your order status and available delivery details." },
    { heading: "Can I subscribe to daily milk delivery?", body: "Sign in and open My Subscriptions to start a subscription and review its plan and delivery details. From a subscription you can pause, resume, cancel, or skip an upcoming delivery." },
  ]} />;
}
