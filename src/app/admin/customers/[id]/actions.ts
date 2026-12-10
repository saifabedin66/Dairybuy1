"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminContext } from "@/lib/services/admin-authorization";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function updateAdminCustomerProfileAction(formData: FormData) {
  const customerId = String(formData.get("customer_id") ?? "").trim();
  const fullName = String(formData.get("full_name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const returnPath = UUID.test(customerId) ? `/admin/customers/${customerId}?profileResult=` : "/admin/customers?profileResult=";

  if (!UUID.test(customerId) || !fullName || fullName.length > 120 ||
      phone.length > 20 || (phone && !/^[+0-9 ()-]{7,20}$/.test(phone))) {
    redirect(returnPath + "invalid#customer-profile");
  }

  const context = await getAdminContext();
  if (!context.ok) redirect(returnPath + "denied#customer-profile");

  const { error } = await context.supabase.rpc("admin_update_customer_profile", {
    p_customer_id: customerId,
    p_full_name: fullName,
    p_phone: phone || null,
  });
  if (error) {
    console.error("[admin/customers/profile] update failed", { code: error.code ?? "UNKNOWN" });
    redirect(returnPath + "failed#customer-profile");
  }

  revalidatePath(`/admin/customers/${customerId}`);
  revalidatePath("/admin/customers");
  revalidatePath("/account");
  revalidatePath("/checkout");
  redirect(returnPath + "success#customer-profile");
}
