"use server";

import { revalidatePath } from "next/cache";
import { isAdminOrOwner } from "@/lib/services/auth-service";
import {
  getAvailableAdminSubscriptionDeliveryActions,
  isValidSubscriptionDeliveryId,
  type AdminSubscriptionDeliveryAction,
} from "@/lib/services/admin-subscription-deliveries";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";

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

  if (!isServerSupabaseConfigured()) {
    return { success: false, message: "Database service is not configured." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, message: "Your session has expired. Sign in again." };
  }

  const { data: roles, error: roleError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id);

  if (roleError || !(roles ?? []).some((entry) => isAdminOrOwner(entry.role))) {
    return { success: false, message: "Only the primary Dairybuy Admin can manage subscription deliveries." };
  }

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
