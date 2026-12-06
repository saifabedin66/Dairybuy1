"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminContext } from "@/lib/services/admin-authorization";

export async function reviewSubscriptionRefundAction(formData: FormData) {
  const requestId = String(formData.get("refund_request_id") ?? "").trim();
  const decision = String(formData.get("decision") ?? "");
  const reason = String(formData.get("decision_reason") ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId) ||
      (decision !== "approve" && decision !== "reject") || !reason || reason.length > 500) {
    redirect("/admin/subscription-refunds?result=invalid");
  }
  const context = await getAdminContext();
  if (!context.ok) redirect("/admin/subscription-refunds?result=denied");
  const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
    name: string,
    args: Record<string, string>,
  ) => Promise<{ error: { code?: string } | null }>;
  const { error } = await rpc("review_subscription_refund", {
    p_refund_request_id: requestId,
    p_decision: decision,
    p_decision_reason: reason,
  });
  if (error) {
    console.error("[admin/subscription-refunds] review failed", { code: error.code });
    redirect("/admin/subscription-refunds?result=failed");
  }
  revalidatePath("/admin/subscription-refunds");
  revalidatePath("/account/wallet");
  redirect("/admin/subscription-refunds?result=success");
}
