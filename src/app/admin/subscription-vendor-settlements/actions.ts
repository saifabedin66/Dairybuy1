"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminContext } from "@/lib/services/admin-authorization";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type RpcResult = { error: { code?: string } | null };
type Rpc = (name: string, args: Record<string, string | null>) => Promise<RpcResult>;

function back(result: string): never {
  redirect("/admin/subscription-vendor-settlements?result=" + encodeURIComponent(result));
}

async function call(name: string, args: Record<string, string | null>) {
  const context = await getAdminContext();
  if (!context.ok) back("denied");
  const rpc = context.supabase.rpc as unknown as Rpc;
  const { error } = await rpc.call(context.supabase, name, args);
  if (error) {
    console.error("[admin/vendor-settlements] review failed", { functionName: name, code: error.code ?? "unknown" });
    back(error.code === "42501" ? "denied" : "failed");
  }
  revalidatePath("/admin/subscription-vendor-settlements");
  revalidatePath("/admin/subscription-deliveries");
  revalidatePath("/account/subscriptions");
}

export async function reviewVendorSettlementAction(formData: FormData) {
  const settlementId = String(formData.get("settlementId") ?? "").trim();
  const decision = String(formData.get("decision") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!UUID_PATTERN.test(settlementId) || (decision !== "approve" && decision !== "reject") ||
      reason.length < 5 || reason.length > 500) back("invalid");
  await call("review_subscription_vendor_change_settlement", {
    p_settlement_id: settlementId, p_decision: decision, p_reason: reason,
  });
  back("success");
}

export async function rejectVendorCollectionAction(formData: FormData) {
  const collectionId = String(formData.get("collectionId") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!UUID_PATTERN.test(collectionId) || reason.length < 5 || reason.length > 500) back("invalid");
  await call("review_subscription_vendor_change_collection", {
    p_collection_id: collectionId, p_reason: reason,
  });
  back("success");
}

export async function reviewVendorCashHandoverAction(formData: FormData) {
  const handoverId = String(formData.get("handoverId") ?? "").trim();
  const decision = String(formData.get("decision") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!UUID_PATTERN.test(handoverId) || (decision !== "accept" && decision !== "dispute") ||
      (decision === "dispute" && reason.length < 5) || reason.length > 500) back("invalid");
  await call("review_subscription_vendor_change_cash_handover", {
    p_handover_id: handoverId, p_action: decision, p_reason: reason || null,
  });
  back("success");
}
