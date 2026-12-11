"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminContext } from "@/lib/services/admin-authorization";
import { revalidateCustomerOrderSurfaces } from "@/lib/services/order-revalidation";

type CodRpcResponse = {
  data?: Array<Record<string, unknown>> | null;
  error: { code?: string } | null;
};
type CodRpc = (
  name: string,
  args: Record<string, unknown>,
) => Promise<CodRpcResponse>;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_INTEGER_PAISE = 2_147_483_647;

function isUuid(value: FormDataEntryValue | null): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function rupeesToPaise(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [rupees, fraction = ""] = normalized.split(".");
  const paise = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(paise) && paise >= 0 && paise <= MAX_INTEGER_PAISE
    ? paise
    : null;
}

function safeRpcMessage(code?: string) {
  if (code === "42501") return "You are not authorized to perform this cash operation.";
  if (code === "P0002") return "The order or cash record was not found. Refresh and try again.";
  if (code === "23505") return "This cash record has already been submitted. Refresh the page.";
  if (code === "22023" || code === "23514") {
    return "The cash values or current status are invalid. Review the record and try again.";
  }
  return "The cash operation could not be completed. Refresh and try again.";
}

async function callAdminRpc(
  name: string,
  args: Record<string, unknown>,
): Promise<{ data: Array<Record<string, unknown>> | null; error: { code?: string } | null }> {
  const context = await getAdminContext();
  if (!context.ok) {
    return {
      data: null,
      error: { code: context.reason === "unconfigured" ? "P0002" : "42501" },
    };
  }
  const rpc = context.supabase.rpc as unknown as CodRpc;
  const result = await rpc.call(context.supabase, name, args);
  if (result.error) {
    console.error("[admin/cod] RPC failed", {
      functionName: name,
      code: result.error.code ?? "unknown",
    });
  }
  return { data: result.data ?? null, error: result.error };
}

function redirectWithMessage(path: string, key: "notice" | "error", value: string): never {
  redirect(`${path}?${key}=${encodeURIComponent(value)}`);
}

function revalidateCod(orderId?: string) {
  revalidatePath("/admin/cod");
  if (orderId) {
    revalidatePath(`/admin/cod/${orderId}`);
    revalidateCustomerOrderSurfaces(orderId);
  }
}

export async function recordCodCashCollectionAction(formData: FormData) {
  const orderId = formData.get("orderId");
  const receipt = String(formData.get("receiptReference") ?? "").trim();
  const notes = String(formData.get("collectionNotes") ?? "").trim();

  if (!isUuid(orderId) || receipt.length > 120 || notes.length > 500) {
    redirectWithMessage("/admin/cod", "error", "Enter a valid order, receipt reference and note.");
  }

  const { error } = await callAdminRpc("record_primary_admin_cod_collection", {
    p_order_id: orderId,
    p_receipt_reference: receipt || null,
    p_collection_notes: notes || null,
  });
  if (error) redirectWithMessage(`/admin/cod/${orderId}`, "error", safeRpcMessage(error.code));

  revalidateCod(orderId);
  redirectWithMessage(`/admin/cod/${orderId}`, "notice", "Cash collection recorded. COD payment remains pending until verified.");
}

export async function reviewCodCashCollectionAction(formData: FormData) {
  const orderId = formData.get("orderId");
  const decision = formData.get("decision");
  const note = String(formData.get("reviewNote") ?? "").trim();
  if (!isUuid(orderId) || (decision !== "verify" && decision !== "reject") ||
      note.length > 500 || (decision === "reject" && note.length < 5)) {
    redirectWithMessage("/admin/cod", "error", "Choose a valid review decision and provide a reason when rejecting.");
  }

  const { error } = await callAdminRpc("review_cod_cash_collection", {
    p_order_id: orderId,
    p_decision: decision,
    p_note: note || null,
  });
  if (error) redirectWithMessage(`/admin/cod/${orderId}`, "error", safeRpcMessage(error.code));

  revalidateCod(orderId);
  redirectWithMessage(`/admin/cod/${orderId}`, "notice",
    decision === "verify" ? "Cash verified and COD payment captured." : "Cash collection rejected; COD payment remains pending.");
}

export async function resolveCodCollectionDiscrepancyAction(formData: FormData) {
  const orderId = formData.get("orderId");
  const amount = rupeesToPaise(formData.get("correctedAmountRupees"));
  const reason = String(formData.get("reason") ?? "").trim();
  const evidence = String(formData.get("evidenceReference") ?? "").trim();
  if (!isUuid(orderId) || amount === null || amount <= 0 ||
      reason.length < 5 || reason.length > 500 || evidence.length > 200) {
    redirectWithMessage("/admin/cod", "error", "Enter a valid corrected amount, reason (5–500 characters) and evidence reference.");
  }

  const { error } = await callAdminRpc("resolve_cod_collection_discrepancy", {
    p_order_id: orderId,
    p_corrected_amount_paise: amount,
    p_reason: reason,
    p_evidence_reference: evidence || null,
  });
  if (error) redirectWithMessage(`/admin/cod/${orderId}`, "error", safeRpcMessage(error.code));

  revalidateCod(orderId);
  redirectWithMessage(`/admin/cod/${orderId}`, "notice",
    "Discrepancy adjustment recorded. Exact reconciliation verifies the COD payment; any remaining variance stays disputed.");
}

export async function submitCashHandoverAction(formData: FormData) {
  const ids = formData.getAll("collectionIds");
  const amount = rupeesToPaise(formData.get("receivedAmountRupees"));
  const idempotencyKey = formData.get("idempotencyKey");
  const collectionIds = ids.filter((value): value is string => typeof value === "string");
  if (!collectionIds.length || collectionIds.length > 200 ||
      collectionIds.some(id => !UUID_PATTERN.test(id)) ||
      new Set(collectionIds).size !== collectionIds.length ||
      amount === null || !isUuid(idempotencyKey)) {
    redirectWithMessage("/admin/cod", "error", "Select 1–200 unique collections and enter a valid received amount.");
  }

  const { error } = await callAdminRpc("submit_delivery_cash_handover", {
    p_collection_ids: collectionIds,
    p_received_amount_paise: amount,
    p_idempotency_key: idempotencyKey,
  });
  if (error) redirectWithMessage("/admin/cod", "error", safeRpcMessage(error.code));

  revalidateCod();
  redirectWithMessage("/admin/cod", "notice", "Cash handover submitted. It is not a COD payment capture.");
}

export async function reviewCashHandoverAction(formData: FormData) {
  const handoverId = formData.get("handoverId");
  const decision = formData.get("decision");
  const note = String(formData.get("reviewNote") ?? "").trim();
  if (!isUuid(handoverId) || (decision !== "accept" && decision !== "dispute") ||
      note.length > 500 || (decision === "dispute" && note.length < 5)) {
    redirectWithMessage("/admin/cod", "error", "Choose a valid handover decision and add a reason when disputing.");
  }

  const { error } = await callAdminRpc("review_delivery_cash_handover", {
    p_handover_id: handoverId,
    p_decision: decision,
    p_note: note || null,
  });
  if (error) redirectWithMessage("/admin/cod", "error", safeRpcMessage(error.code));

  revalidateCod();
  redirectWithMessage("/admin/cod", "notice",
    decision === "accept" ? "Cash handover accepted." : "Cash handover disputed for recount.");
}

export async function correctCashHandoverAction(formData: FormData) {
  const handoverId = formData.get("handoverId");
  const amount = rupeesToPaise(formData.get("correctedReceivedAmountRupees"));
  const reason = String(formData.get("reason") ?? "").trim();
  const evidence = String(formData.get("evidenceReference") ?? "").trim();
  if (!isUuid(handoverId) || amount === null || reason.length < 5 ||
      reason.length > 500 || evidence.length > 200) {
    redirectWithMessage("/admin/cod", "error", "Enter a valid recount amount, reason and evidence reference.");
  }

  const { error } = await callAdminRpc("correct_delivery_cash_handover", {
    p_handover_id: handoverId,
    p_corrected_received_amount_paise: amount,
    p_reason: reason,
    p_evidence_reference: evidence || null,
  });
  if (error) redirectWithMessage("/admin/cod", "error", safeRpcMessage(error.code));

  revalidateCod();
  redirectWithMessage("/admin/cod", "notice", "Handover recount saved. The batch is submitted again for review.");
}
