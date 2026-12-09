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

export async function submitVendorCashHandoverAction(formData: FormData) {
  const ids = formData.getAll("collectionIds");
  const collectionIds = ids.filter((value): value is string => typeof value === "string");
  const amountText = String(formData.get("receivedAmountRupees") ?? "").trim();
  const match = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.exec(amountText);
  const [rupees, fraction = ""] = amountText.split(".");
  const amountPaise = match ? Number(rupees) * 100 + Number(fraction.padEnd(2, "0")) : Number.NaN;
  const idempotencyKey = String(formData.get("idempotencyKey") ?? "").trim();
  if (!collectionIds.length || collectionIds.length > 200 ||
      collectionIds.some((id) => !UUID_PATTERN.test(id)) ||
      new Set(collectionIds).size !== collectionIds.length ||
      !Number.isSafeInteger(amountPaise) || amountPaise < 0 || amountPaise > 9_223_372_036_854_775_807 ||
      !UUID_PATTERN.test(idempotencyKey)) back("invalid");

  const context = await getAdminContext();
  if (!context.ok) back("denied");
  const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
    name: string, args: Record<string, unknown>
  ) => Promise<RpcResult>;
  const { error } = await rpc("submit_subscription_vendor_change_cash_handover", {
    p_collection_ids: collectionIds,
    p_received_amount_paise: amountPaise,
    p_idempotency_key: idempotencyKey,
  });
  if (error) {
    console.error("[admin/vendor-settlements] handover submit failed", { code: error.code ?? "unknown" });
    back("failed");
  }
  revalidatePath("/admin/subscription-vendor-settlements");
  revalidatePath("/admin/subscription-deliveries");
  back("success");
}

export async function cancelVendorSettlementAction(formData: FormData) {
  const settlementId = String(formData.get("settlementId") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!UUID_PATTERN.test(settlementId) || reason.length < 5 || reason.length > 500) back("invalid");
  await call("cancel_subscription_vendor_change_settlement", {
    p_settlement_id: settlementId, p_reason: reason,
  });
  back("success");
}
