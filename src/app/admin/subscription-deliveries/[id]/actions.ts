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
    const assignRpc = supabase.rpc as unknown as (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<DeliveryRpcResponse>;
    const { error: assignmentError } = await assignRpc(
      "assign_subscription_delivery",
      { p_delivery_id: deliveryId, p_staff_id: context.user.id },
    );
    if (assignmentError) {
      return {
        success: false,
        message: assignmentError.code === "42501"
          ? "Only the Primary Admin can assign this delivery."
          : "The delivery could not be assigned to the Primary Admin. Refresh and try again.",
      };
    }
    rpcName = "start_subscription_delivery";
    rpcArgs = { p_delivery_id: deliveryId };
  } else if (action === "complete") {
    rpcName = "complete_subscription_delivery";
    rpcArgs = { p_delivery_id: deliveryId };
  } else {
    rpcName = "fail_subscription_delivery";
    rpcArgs = { p_delivery_id: deliveryId, p_reason: reason };
  }

  // The generated Database type predates these Phase 5.7 public RPC wrappers.
  // Keep the narrow cast local; do not replace generated types or bypass RLS.
  const rpc = supabase.rpc as unknown as (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<DeliveryRpcResponse>;

  const { error } = await rpc(rpcName, rpcArgs);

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
        : "Delivery marked as failed. The database handled the reservation release.";

  return { success: true, message: successMessage };
}
