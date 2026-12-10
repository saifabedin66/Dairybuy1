"use server";

import { revalidatePath } from "next/cache";
import { getAdminContext } from "@/lib/services/admin-authorization";
import { isValidOrderId } from "@/lib/services/admin-order-filters";
import { getNextOrderStatus } from "@/lib/services/order-fulfillment";

export type TransitionOrderState = {
  success: boolean;
  message: string;
  resultingStatus?: string;
};

type OrderRpcResponse = {
  data?: Array<{
    resulting_status: string;
    was_already_applied: boolean;
  }> | null;
  error: { code?: string } | null;
};

type OrderRpc = (
  name: string,
  args: Record<string, unknown>,
) => Promise<OrderRpcResponse>;

export async function transitionOrderAction(
  _previousState: TransitionOrderState,
  formData: FormData,
): Promise<TransitionOrderState> {
  const orderId = formData.get("orderId");
  const currentStatus = formData.get("currentStatus");
  const noteValue = formData.get("note");

  if (typeof orderId !== "string" || !isValidOrderId(orderId)) {
    return { success: false, message: "Invalid order reference. Refresh the page and try again." };
  }
  if (typeof currentStatus !== "string") {
    return { success: false, message: "Order status is missing. Refresh the page and try again." };
  }

  const nextStatus = getNextOrderStatus(currentStatus);
  if (!nextStatus) {
    return { success: false, message: "This order has no further available status transition." };
  }

  const note = typeof noteValue === "string" ? noteValue.trim() : "";
  if (note.length > 500) {
    return { success: false, message: "The note must be 500 characters or fewer." };
  }

  const context = await getAdminContext();
  if (!context.ok) {
    const message = context.reason === "unconfigured"
      ? "Database service is not configured."
      : context.reason === "unauthenticated"
        ? "Your session has expired. Please sign in again."
        : "You are not authorized to update orders.";
    return { success: false, message };
  }
  const { supabase } = context;

  const isDispatch = nextStatus === "out_for_delivery";
  const { data, error } = await (supabase.rpc as unknown as OrderRpc).call(
    supabase,
    isDispatch
      ? "dispatch_one_time_cod_order_as_primary_admin"
      : "transition_one_time_cod_order",
    isDispatch
      ? { p_order_id: orderId, p_note: note || null }
      : {
          p_order_id: orderId,
          p_next_status: nextStatus,
          p_note: note || null,
        },
  );

  if (error) {
    if (error.code === "42501") {
      return { success: false, message: "You are not authorized to update this order." };
    }
    if (error.code === "P0002") {
      return { success: false, message: "Order not found. Refresh the order queue." };
    }
    if (error.code === "22023" || error.code === "23514") {
      return { success: false, message: "The order changed or this transition is no longer valid. Refresh and try again." };
    }
    return { success: false, message: "Order status could not be updated. Please refresh and try again." };
  }

  const result = data?.[0];
  if (!result) {
    return { success: false, message: "The server returned no order update. Refresh and try again." };
  }

  // The order detail page is shared by the customer and Admin. Revalidate
  // both customer order surfaces after the authoritative database transition.
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/account/orders");
  revalidatePath(`/orders/${orderId}`);

  return {
    success: true,
    resultingStatus: result.resulting_status,
    message: result.was_already_applied
      ? "This status was already applied. The order is up to date."
      : `Order status updated to ${result.resulting_status.replaceAll("_", " ")}.`,
  };
}
