"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminContext } from "@/lib/services/admin-authorization";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function manageAdminCustomerAddressAction(formData: FormData) {
  const customerId = String(formData.get("customer_id") ?? "").trim();
  const addressId = String(formData.get("address_id") ?? "").trim();
  const operation = String(formData.get("operation") ?? "").trim();
  const validOperation = ["create", "update", "set_default", "delete"].includes(operation);
  const returnPath = UUID.test(customerId) ? `/admin/customers/${customerId}?addressResult=` : "/admin/customers?addressResult=";

  if (!UUID.test(customerId) || !validOperation ||
      (["update", "set_default", "delete"].includes(operation) && !UUID.test(addressId))) {
    redirect(returnPath + "invalid#customer-addresses");
  }

  const context = await getAdminContext();
  if (!context.ok) redirect(returnPath + "denied#customer-addresses");

  const fields = {
    p_operation: operation,
    p_customer_id: customerId,
    p_address_id: addressId || null,
    p_address_type: String(formData.get("address_type") ?? "home").trim(),
    p_recipient_name: String(formData.get("recipient_name") ?? "").trim(),
    p_phone: String(formData.get("phone") ?? "").trim().replace(/[\s()-]/g, ""),
    p_address_line1: String(formData.get("address_line1") ?? "").trim(),
    p_address_line2: String(formData.get("address_line2") ?? "").trim() || null,
    p_landmark: String(formData.get("landmark") ?? "").trim() || null,
    p_city: String(formData.get("city") ?? "Kolkata").trim(),
    p_state: String(formData.get("state") ?? "West Bengal").trim(),
    p_pincode: String(formData.get("pincode") ?? "").trim(),
  };

  if (["create", "update"].includes(operation)) {
    if (!fields.p_recipient_name || fields.p_recipient_name.length > 100 ||
        !/^\+?[1-9]\d{7,14}$/.test(fields.p_phone) ||
        !fields.p_address_line1 || fields.p_address_line1.length > 500 ||
        !/^[0-9]{6}$/.test(fields.p_pincode) ||
        !["home", "work", "other"].includes(fields.p_address_type) ||
        fields.p_address_line2 && fields.p_address_line2.length > 500 ||
        fields.p_landmark && fields.p_landmark.length > 250) {
      redirect(returnPath + "invalid#customer-addresses");
    }
  }

  const { error } = await context.supabase.rpc("admin_manage_customer_address", fields);
  if (error) {
    console.error("[admin/customers/address] operation failed", { code: error.code ?? "UNKNOWN", operation });
    const result = error.code === "23503" ? "linked" : error.code === "22023" ? "invalid" : "failed";
    redirect(returnPath + result + "#customer-addresses");
  }

  revalidatePath(`/admin/customers/${customerId}`);
  revalidatePath("/admin/customers");
  revalidatePath("/account");
  revalidatePath("/checkout");
  redirect(returnPath + "success#customer-addresses");
}
