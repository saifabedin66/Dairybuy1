"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, isServerSupabaseConfigured } from "@/lib/supabase/server";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export async function customerSubscriptionAction(formData: FormData) {
  const subscriptionId = String(formData.get("subscription_id") ?? "").trim();
  const action = String(formData.get("subscription_action") ?? "");
  const skipDate = String(formData.get("skip_date") ?? "").trim();
  const itemId = String(formData.get("subscription_item_id") ?? "").trim();
  const newVendorId = String(formData.get("new_vendor_id") ?? "").trim();
  const effectiveFrom = String(formData.get("effective_from") ?? "").trim();
  const idempotencyKey = String(formData.get("idempotency_key") ?? "").trim();
  const refundAmountText = String(formData.get("refund_amount") ?? "").trim();
  const refundAmountMatch = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(refundAmountText);
  const refundAmountPaise = refundAmountMatch
    ? Number(refundAmountMatch[1]) * 100 + Number((refundAmountMatch[2] ?? "").padEnd(2, "0"))
    : Number.NaN;
  const refundReason = String(formData.get("refund_reason") ?? "").trim();
  const path = "/account/subscriptions/" + encodeURIComponent(subscriptionId);

  if (!isServerSupabaseConfigured()) redirect("/login?next=" + encodeURIComponent(path));
  if (!subscriptionId) redirect("/account/subscriptions");

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login?next=" + encodeURIComponent(path));

  const { data: ownedSubscription, error: ownershipError } = await supabase
    .from("subscriptions")
    .select("id,status")
    .eq("id", subscriptionId)
    .eq("customer_id", user.id)
    .maybeSingle();
  if (ownershipError || !ownedSubscription) redirect("/account/subscriptions");

  let failed = false;
  try {
    if (action === "pause") {
      const { error } = await supabase.rpc("pause_subscription", {
        p_subscription_id: subscriptionId,
      });
      if (error) throw error;
    } else if (action === "resume") {
      const { error } = await supabase.rpc("resume_subscription", {
        p_subscription_id: subscriptionId,
      });
      if (error) throw error;
    } else if (action === "cancel") {
      const { error } = await supabase.rpc("cancel_subscription", {
        p_subscription_id: subscriptionId,
        p_reason: "Customer requested cancellation",
      });
      if (error) throw error;
    } else if (action === "skip") {
      if (!datePattern.test(skipDate) || !uuidPattern.test(idempotencyKey)) {
        throw new Error("Invalid skip request");
      }
      const { data: existingSkip, error: existingSkipError } = await supabase
        .from("subscription_skip_records")
        .select("id")
        .eq("subscription_id", subscriptionId)
        .eq("skip_date", skipDate)
        .maybeSingle();
      if (existingSkipError) throw existingSkipError;
      if (!existingSkip) {
        const { error } = await supabase.rpc("skip_subscription_delivery", {
          p_subscription_id: subscriptionId,
          p_skip_date: skipDate,
          p_reason: null,
          p_idempotency_key: idempotencyKey,
        });
        if (error) throw error;
      }
    } else if (action === "request_refund") {
      if (!Number.isSafeInteger(refundAmountPaise) || refundAmountPaise <= 0 ||
          refundAmountPaise > 2147483647 || !uuidPattern.test(idempotencyKey) ||
          refundReason.length > 300) {
        throw new Error("Invalid refund request");
      }
      const rpc = supabase.rpc.bind(supabase) as unknown as (
        name: string,
        args: Record<string, string | number | null>,
      ) => Promise<{ error: { message?: string } | null }>;
      const { error } = await rpc("request_subscription_refund", {
        p_subscription_id: subscriptionId,
        p_amount_paise: refundAmountPaise,
        p_customer_reason: refundReason || null,
        p_idempotency_key: idempotencyKey,
      });
      if (error) throw error;
    } else if (action === "change_vendor") {
      if (!uuidPattern.test(itemId) || !newVendorId || newVendorId.length > 128 ||
          !datePattern.test(effectiveFrom) || !uuidPattern.test(idempotencyKey)) {
        throw new Error("Invalid vendor change request");
      }
      const rpc = supabase.rpc.bind(supabase) as unknown as (
        name: string,
        args: Record<string, string>,
      ) => Promise<{ error: { message?: string } | null }>;
      const { error } = await rpc("request_subscription_item_vendor_change_settlement", {
        p_subscription_id: subscriptionId,
        p_subscription_item_id: itemId,
        p_new_vendor_id: newVendorId,
        p_effective_from: effectiveFrom,
        p_idempotency_key: idempotencyKey,
      });
      if (error) throw error;
    } else {
      throw new Error("Unsupported subscription action");
    }
  } catch (error) {
    console.error("[subscriptions:customer-action] request failed", {
      action,
      code: typeof error === "object" && error !== null && "code" in error
        ? String(error.code)
        : undefined,
      message: typeof error === "object" && error !== null && "message" in error
        ? String(error.message)
        : error instanceof Error ? error.message : "Unknown error",
      details: typeof error === "object" && error !== null && "details" in error
        ? String(error.details ?? "")
        : undefined,
      hint: typeof error === "object" && error !== null && "hint" in error
        ? String(error.hint ?? "")
        : undefined,
    });
    failed = true;
  }

  revalidatePath(path);
  revalidatePath("/account/subscriptions");
  revalidatePath("/account/wallet");
  redirect(path + (failed ? "?action=failed" : "?action=success"));
}
