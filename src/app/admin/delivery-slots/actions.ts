"use server";
import { revalidatePath } from "next/cache";
import { getAdminContext } from "@/lib/services/admin-authorization";
export type DeliverySlotMutationState = { success: boolean; message: string };
const timePattern = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;
function normalizeTime(value: string): string | null {
 const match = timePattern.exec(value.trim());
 if (!match) return null;
 return `${match[1]}:${match[2]}:${match[3] ?? "00"}`;
}
function value(form: FormData, key: string): string { return String(form.get(key) ?? "").trim(); }
function checked(form: FormData, key: string): boolean {
 const raw = value(form, key).toLowerCase();
 return raw === "on" || raw === "true" || raw === "1";
}
export async function saveDeliverySlotAction(_previous: DeliverySlotMutationState, form: FormData): Promise<DeliverySlotMutationState> {
 const id = value(form, "id");
 const label = value(form, "label");
 const startTime = normalizeTime(value(form, "start_time"));
 const endTime = normalizeTime(value(form, "end_time"));
 const orderCutoffTime = normalizeTime(value(form, "order_cutoff_time"));
 const cancellationDeadlineTime = normalizeTime(value(form, "cancellation_deadline_time"));
 const isActive = checked(form, "is_active");
 if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) || label.length < 2 || label.length > 50 || !startTime || !endTime || !orderCutoffTime || !cancellationDeadlineTime) {
  return { success: false, message: "Check the slot details. Times must use HH:MM and the slot must be valid." };
 }
 const context = await getAdminContext();
 if (!context.ok) return { success: false, message: context.reason === "unauthenticated" ? "Your Admin session has expired. Sign in again." : "Only the verified primary Dairybuy Admin can make this change." };
 const { data, error } = await context.supabase.rpc("admin_save_delivery_slot", {
  p_slot_id: id,
  p_label: label,
  p_start_time: startTime,
  p_end_time: endTime,
  p_order_cutoff_time: orderCutoffTime,
  p_cancellation_deadline_time: cancellationDeadlineTime,
  p_is_active: isActive,
 });
 if (error || !data) {
  console.error("[admin/delivery-slots] save failed", { code: error?.code ?? "UNKNOWN", message: error?.message ?? "unknown" });
  if (error?.code === "42501") return { success: false, message: "Only the verified primary Dairybuy Admin can make this change." };
  if (error?.code === "23514") return { success: false, message: "At least one delivery slot must remain active." };
  if (error?.code === "22023") return { success: false, message: "The delivery-slot times or details are invalid." };
  return { success: false, message: "The delivery slot could not be saved. Refresh and try again." };
 }
 revalidatePath("/admin/delivery-slots");
 revalidatePath("/admin");
 revalidatePath("/api/delivery-slots");
 revalidatePath("/checkout");
 revalidatePath("/account/subscriptions");
 return { success: true, message: "Delivery slot saved successfully." };
}
