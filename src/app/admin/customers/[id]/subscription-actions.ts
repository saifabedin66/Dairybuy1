"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminContext } from "@/lib/services/admin-authorization";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function manageAdminCustomerSubscriptionAction(formData: FormData) {
  const customerId = String(formData.get("customer_id") ?? "").trim();
  const subscriptionId = String(formData.get("subscription_id") ?? "").trim();
  const operation = String(formData.get("operation") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  const returnPath = UUID.test(customerId)
    ? `/admin/customers/${customerId}?subscriptionResult=`
    : "/admin/customers?subscriptionResult=";

  if (!UUID.test(customerId) || !UUID.test(subscriptionId) ||
      !["pause", "resume", "cancel"].includes(operation) ||
      (operation === "cancel" && (!reason || reason.length > 300))) {
    redirect(returnPath + "invalid#subscription-history");
  }

  const context = await getAdminContext();
  if (!context.ok) redirect(returnPath + "denied#subscription-history");

  const { data: subscription, error: lookupError } = await context.supabase
    .from("subscriptions")
    .select("id,status")
    .eq("id", subscriptionId)
    .eq("customer_id", customerId)
    .maybeSingle();

  if (lookupError || !subscription) redirect(returnPath + "not-found#subscription-history");

  const allowed =
    (operation === "pause" && subscription.status === "active") ||
    (operation === "resume" && subscription.status === "paused") ||
    (operation === "cancel" && ["active", "paused"].includes(subscription.status));
  if (!allowed) redirect(returnPath + "stale#subscription-history");

  const result = operation === "pause"
    ? await context.supabase.rpc("pause_subscription", { p_subscription_id: subscriptionId })
    : operation === "resume"
      ? await context.supabase.rpc("resume_subscription", { p_subscription_id: subscriptionId })
      : await context.supabase.rpc("cancel_subscription", {
          p_subscription_id: subscriptionId,
          p_reason: reason,
        });

  if (result.error) {
    console.error("[admin/customers/subscription] lifecycle operation failed", {
      code: result.error.code ?? "UNKNOWN",
      operation,
    });
    const status = result.error.code === "42501" ? "denied"
      : result.error.code === "P0002" ? "not-found"
      : result.error.code === "23514" || result.error.code === "22023" ? "policy"
      : "failed";
    redirect(returnPath + status + "#subscription-history");
  }

  revalidatePath(`/admin/customers/${customerId}`);
  revalidatePath("/admin/subscription-deliveries");
  revalidatePath("/admin/reports/subscriptions");
  revalidatePath("/account/subscriptions");
  revalidatePath(`/account/subscriptions/${subscriptionId}`);
  redirect(returnPath + "success#subscription-history");
}
