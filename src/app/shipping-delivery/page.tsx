import { PolicyPage } from "@/components/content/PolicyPage";
import { Container } from "@/components/brand/Container";
import { DeliveryInfo } from "@/components/delivery/DeliveryInfo";

export default function ShippingDeliveryPage() {
  return (
    <>
      <PolicyPage title="Shipping & Delivery Policy" intro="Dairybuy coordinates local delivery for serviceable Kolkata addresses. The active delivery-slot service, rather than a static page, determines which windows can be booked." sections={[
        { heading: "Delivery availability", body: "Delivery is available only in supported service areas. Customers must select a serviceable delivery address and an active slot during checkout." },
        { heading: "Delivery windows and cut-offs", body: "The live delivery-slot configuration below provides current windows, order cut-offs and cancellation deadlines. A slot is not guaranteed until checkout confirms it." },
        { heading: "Delivery issues", body: "If an order is delayed, incomplete or delivered to the wrong address, retain the order number and contact Dairybuy through the official support channel once it is confirmed by the owner." },
      ]} />
      <Container className="max-w-3xl pb-12"><DeliveryInfo /></Container>
    </>
  );
}
