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
      !Array.isArray(input["items"]) || input["items"].length < 1 || input["items"].length > 20) return null;
  const items = input["items"] as unknown[];
  for (const rawItem of items) {
    if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) return null;
    const item = rawItem as Record<string, unknown>;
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
    if (!input) return NextResponse.json({ success: false, error: "Choose a valid address, delivery slot, start date, plan and milk quantity." }, { status: 400, headers });
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ success: false, error: "Please sign in to continue." }, { status: 401, headers });
    const { data, error } = await supabase.rpc("quote_subscription", {
      p_address_id: input["addressId"],
      p_delivery_slot_id: input["deliverySlotId"],
      p_start_date: input["startDate"],
      p_plan_type: input["planType"],
      p_items: input["items"] as unknown as Json,
    });
    if (error) {
      return NextResponse.json({ success: false, error: "We could not quote this subscription. Check the selected milk, vendor, address and start date." }, { status: 422, headers });
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return NextResponse.json({ success: false, error: "The database returned an invalid quote." }, { status: 503, headers });
    }
    const quote = data as Record<string, unknown>;
    return NextResponse.json({
      success: true,
      data: {
        plan_type: quote["plan_type"],
        duration_days: quote["duration_days"],
        start_date: quote["start_date"],
        end_date: quote["end_date"],
        subtotal_paise: quote["subtotal_paise"],
        delivery_fee_paise: quote["delivery_fee_paise"],
        discount_paise: quote["discount_paise"],
        total_paise: quote["total_paise"],
        items: quote["items"],
      },
    }, { headers });
  } catch (error) {
    console.error("[api/subscriptions/quote] failed:", error);
    return NextResponse.json({ success: false, error: "Unable to calculate your subscription total right now." }, { status: 503, headers });
  }
}
