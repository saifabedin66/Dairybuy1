"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminContext } from "@/lib/services/admin-authorization";

export async function recordSubscriptionPackageCollection(formData: FormData) {
  const subscriptionId = String(formData.get("subscription_id") ?? "").trim();
  const idempotencyKey = String(formData.get("idempotency_key") ?? "").trim();
  const receiptReference = String(formData.get("receipt_reference") ?? "").trim();
  const notes = String(formData.get("collection_notes") ?? "").trim();
  const returnTo = String(formData.get("return_to") ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(subscriptionId) ||
      !/^[0-9a-f]{8}-[0-9-]{27}$/i.test(idempotencyKey) ||
      receiptReference.length > 120 || notes.length > 500) {
    redirect("/admin/subscription-deliveries");
  }
  const context = await getAdminContext();
  if (!context.ok) redirect("/admin/subscription-deliveries");
  const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
    name: string,
    args: Record<string, string | null>,
  ) => Promise<{ error: { code?: string } | null }>;
  const { error } = await rpc("record_primary_admin_subscription_package_collection", {
    p_subscription_id: subscriptionId,
    p_idempotency_key: idempotencyKey,
    p_receipt_reference: receiptReference || null,
    p_collection_notes: notes || null,
  });
  if (error) {
    console.error("[admin/subscription-deliveries] package collection failed", { code: error.code });
    redirect((returnTo.startsWith("/admin/subscription-deliveries/") ? returnTo : "/admin/subscription-deliveries") + "?package_collection=failed");
  }
  revalidatePath("/admin/subscription-deliveries");
  revalidatePath("/admin/subscription-refunds");
  revalidatePath("/account/subscriptions");
  revalidatePath(`/account/subscriptions/${subscriptionId}`);
  redirect((returnTo.startsWith("/admin/subscription-deliveries/") ? returnTo : "/admin/subscription-deliveries") + "?package_collection=success");
}
