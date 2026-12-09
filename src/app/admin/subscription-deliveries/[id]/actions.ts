"use server";

import { revalidatePath } from "next/cache";
import { getAdminContext } from "@/lib/services/admin-authorization";
import {
  getAvailableAdminSubscriptionDeliveryActions,
  isValidSubscriptionDeliveryId,
  type AdminSubscriptionDeliveryAction,
} from "@/lib/services/admin-subscription-deliveries";

export type AdminSubscriptionDeliveryActionState = {
  success: boolean;
  message: string;
};

type DeliveryRpcResponse = {
  data: unknown;
  error: { code?: string } | null;
};

type DeliveryRpc = (
  name: string,
  args: Record<string, unknown>,
) => Promise<DeliveryRpcResponse>;

const INITIAL_ERROR = "The delivery could not be updated. Refresh and try again.";

export async function adminSubscriptionDeliveryAction(
  _previousState: AdminSubscriptionDeliveryActionState,
  formData: FormData,
): Promise<AdminSubscriptionDeliveryActionState> {
  const deliveryId = String(formData.get("deliveryId") ?? "").trim();
  const action = String(formData.get("action") ?? "");
  const reasonValue = formData.get("reason");
  const reason = typeof reasonValue === "string" ? reasonValue.trim() : "";

  if (!isValidSubscriptionDeliveryId(deliveryId)) {
    return { success: false, message: "Invalid delivery reference. Refresh the page." };
  }

  if (action !== "dispatch" && action !== "complete" && action !== "fail") {
    return { success: false, message: "Unsupported delivery action." };
  }

  if (action === "fail" && (!reason || reason.length > 500)) {
    return {
      success: false,
      message: "Enter a failure reason of 1–500 characters.",
    };
  }

  const context = await getAdminContext();
  if (!context.ok) {
    const message = context.reason === "unconfigured"
      ? "Database service is not configured."
      : context.reason === "unauthenticated"
        ? "Your session has expired. Sign in again."
        : "Only the primary Dairybuy Admin can manage subscription deliveries.";
    return { success: false, message };
  }
  const { supabase } = context;

  const { data: delivery, error: deliveryError } = await supabase
    .from("subscription_deliveries")
    .select("id,status")
    .eq("id", deliveryId)
    .maybeSingle();

  if (deliveryError || !delivery) {
    return { success: false, message: "Delivery not found or no longer accessible." };
  }

  const availableActions = getAvailableAdminSubscriptionDeliveryActions(delivery.status);
  if (!availableActions.includes(action as AdminSubscriptionDeliveryAction)) {
    return {
      success: false,
      message: "The delivery status changed or this action is no longer permitted. Refresh the page.",
    };
  }

  let rpcName: string;
  let rpcArgs: Record<string, unknown>;

  if (action === "dispatch") {
    // Assignment and start are one database transaction. A stale/invalid
    // delivery cannot leave a detached Primary Admin assignment behind.
    rpcName = "dispatch_subscription_delivery_as_primary_admin";
    rpcArgs = { p_delivery_id: deliveryId };
  } else if (action === "complete") {
    rpcName = "complete_subscription_delivery";
    rpcArgs = { p_delivery_id: deliveryId };
  } else {
    rpcName = "fail_subscription_delivery";
    rpcArgs = { p_delivery_id: deliveryId, p_reason: reason };
  }

  // The generated Database type predates these Phase 5.7 and P3.2 public RPC wrappers.
  // Keep the narrow cast local; do not replace generated types or bypass RLS.
  const { error } = await (supabase.rpc as unknown as DeliveryRpc).call(
    supabase,
    rpcName,
    rpcArgs,
  );

  if (error) {
    if (error.code === "42501") {
      return { success: false, message: "The database rejected this delivery action." };
    }
    if (error.code === "P0002") {
      return { success: false, message: "Delivery not found. Refresh the queue." };
    }
    if (error.code === "22023" || error.code === "23514") {
      return {
        success: false,
        message: "The delivery changed or its transition is no longer valid. Refresh and try again.",
      };
    }
    return { success: false, message: INITIAL_ERROR };
  }

  revalidatePath("/admin/subscription-deliveries");
  revalidatePath("/admin/subscription-deliveries/" + deliveryId);

  const successMessage =
    action === "dispatch"
      ? "Delivery dispatched. The database recorded the primary Admin dispatch action."
      : action === "complete"
        ? "Delivery marked as delivered."
        : "Delivery marked as failed. The database applied the inventory policy.";

  return { success: true, message: successMessage };
}

export async function recordSubscriptionVendorSurchargeAction(formData: FormData) {
  const collectionId = String(formData.get("collectionId") ?? "").trim();
  const deliveryId = String(formData.get("deliveryId") ?? "").trim();
  const idempotencyKey = String(formData.get("idempotencyKey") ?? "").trim();
  const amountText = String(formData.get("amountRupees") ?? "").trim();
  const match = /^(?:0|[1-9]\\d*)(?:\\.\\d{1,2})?$/.exec(amountText);
  const [rupees, fraction = ""] = amountText.split(".");
  const amountPaise = match ? Number(rupees) * 100 + Number(fraction.padEnd(2, "0")) : Number.NaN;
  const receipt = String(formData.get("receiptReference") ?? "").trim();
  const notes = String(formData.get("collectionNotes") ?? "").trim();
  const returnPath = "/admin/subscription-deliveries/" + encodeURIComponent(deliveryId);

  if (!isValidSubscriptionDeliveryId(deliveryId) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(collectionId) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey) ||
      !Number.isSafeInteger(amountPaise) || amountPaise < 0 || amountPaise > 2_147_483_647 ||
      receipt.length > 120 || notes.length > 500) {
    return { success: false, message: "Enter a valid cash amount and receipt details." };
  }

  const context = await getAdminContext();
  if (!context.ok) return { success: false, message: "Only the Primary Admin can record this surcharge collection." };
  const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
    name: string, args: Record<string, string | number | null>
  ) => Promise<{ error: { code?: string } | null }>;
  const { error } = await rpc("record_subscription_vendor_change_collection", {
    p_collection_id: collectionId,
    p_delivery_id: deliveryId,
    p_amount_collected_paise: amountPaise,
    p_idempotency_key: idempotencyKey,
    p_receipt_reference: receipt || null,
    p_collection_notes: notes || null,
  });
  if (error) {
    console.error("[admin/subscription-deliveries] surcharge collection failed", { code: error.code ?? "unknown" });
    return { success: false, message: error.code === "42501"
      ? "This delivery is not assigned to the current operator."
      : "Surcharge collection could not be recorded. Refresh and verify the delivery state." };
  }
  revalidatePath("/admin/subscription-deliveries");
  revalidatePath(returnPath);
  revalidatePath("/admin/subscription-vendor-settlements");
  return { success: true, message: "Subscription vendor surcharge collection recorded." };
}
