import { NextResponse } from "next/server";
import type { Json } from "@/lib/supabase/types";
import { createSupabaseServerClient, isServerSupabaseConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

type CheckoutInput = {
  addressId: string;
  deliverySlotId: string;
  startDate: string;
  planType: "7_day" | "30_day";
  paymentMode: "cod";
  idempotencyKey: string;
  expectedTotalPaise: number;
  items: Array<{
    product_variant_id: string;
    vendor_id: string;
    milk_type: "cow" | "buffalo" | "canteen";
    quantity: number;
    quantity_litres: number;
  }>;
};

function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function parseInput(value: unknown): CheckoutInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (typeof input["addressId"] !== "string" || !input["addressId"].trim() ||
      typeof input["deliverySlotId"] !== "string" || !input["deliverySlotId"].trim() ||
      typeof input["startDate"] !== "string" || !isValidCalendarDate(input["startDate"]) ||
      (input["planType"] !== "7_day" && input["planType"] !== "30_day") ||
      input["paymentMode"] !== "cod" ||
      typeof input["expectedTotalPaise"] !== "number" || !Number.isInteger(input["expectedTotalPaise"]) || input["expectedTotalPaise"] < 0 || input["expectedTotalPaise"] > 2147483647 ||
      typeof input["idempotencyKey"] !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input["idempotencyKey"]) ||
      !Array.isArray(input["items"]) || input["items"].length < 1 || input["items"].length > 20) return null;
  for (const raw of input["items"]) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const item = raw as Record<string, unknown>;
    if (typeof item["product_variant_id"] !== "string" || !item["product_variant_id"].trim() ||
        typeof item["vendor_id"] !== "string" || !item["vendor_id"].trim() ||
        !["cow", "buffalo", "canteen"].includes(String(item["milk_type"])) ||
        !Number.isInteger(item["quantity"]) || Number(item["quantity"]) < 1 || Number(item["quantity"]) > 100 ||
        typeof item["quantity_litres"] !== "number" || item["quantity_litres"] < 0.5 ||
        item["quantity_litres"] > 10 || !Number.isInteger(item["quantity_litres"] * 2)) return null;
  }
  return input as CheckoutInput;
}

export async function POST(request: Request) {
  if (!isServerSupabaseConfigured()) {
    return NextResponse.json({ success: false, error: "Subscription service is unavailable." }, { status: 503, headers });
  }
  try {
    const input = parseInput(await request.json());
    if (!input) return NextResponse.json({ success: false, error: "Only cash on delivery is currently available for subscriptions." }, { status: 400, headers });
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ success: false, error: "Please sign in to continue." }, { status: 401, headers });
    const { data, error } = await supabase.rpc("create_subscription_checkout", {
      p_address_id: input["addressId"],
      p_delivery_slot_id: input["deliverySlotId"],
      p_start_date: input["startDate"],
      p_plan_type: input["planType"],
      p_items: input["items"] as unknown as Json,
      p_idempotency_key: input["idempotencyKey"],
      p_payment_mode: input["paymentMode"],
      p_expected_total_paise: input["expectedTotalPaise"],
    });
    if (error || !data?.[0]) {
      console.error("[api/subscriptions/checkout] RPC failed:", error);
      return NextResponse.json({ success: false, error: "We could not create this subscription. Refresh the quote and try again." }, { status: 422, headers });
    }
    const result = data[0];
    return NextResponse.json({
      success: true,
      data: {
        subscriptionId: result.subscription_id,
        subscriptionNumber: result.subscription_number,
        paymentId: result.payment_id,
        amountPaise: result.amount_paise,
        status: result.subscription_status,
        wasReplayed: result.was_replayed,
        paymentMode: input["paymentMode"],
      },
    }, { headers });
  } catch (error) {
    console.error("[api/subscriptions/checkout] failed:", error);
    return NextResponse.json({ success: false, error: "Unable to create your subscription right now." }, { status: 503, headers });
  }
}
