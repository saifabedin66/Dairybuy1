import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient, isServerSupabaseConfigured } from "@/lib/supabase/server";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/admin";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  if (!isServerSupabaseConfigured()) {
    return NextResponse.json({ success: true, data: { active: false } }, { headers });
  }
  try {
    const admin = createSupabaseServiceRoleClient() as unknown as SupabaseClient;
    const { data: config, error: configError } = await admin
      .from("first_order_milk_offer_config")
      .select("max_claims,is_enabled")
      .eq("id", 1)
      .maybeSingle();
    if (configError || !config?.is_enabled) {
      return NextResponse.json({ success: true, data: { active: false } }, { headers });
    }
    const { count, error: countError } = await admin
      .from("first_order_milk_offer_claims")
      .select("customer_id", { count: "exact", head: true });
    if (countError) throw countError;
    const remaining = Math.max(0, config.max_claims - (count ?? 0));
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    let selection: { milkType: string; vendorId: string } | null = null;
    let savingsPaise: number | null = null;
    if (user) {
      const { data: savedSelection, error: selectionError } = await admin
        .from("first_order_milk_offer_selections")
        .select("milk_type,vendor_id")
        .eq("customer_id", user.id)
        .maybeSingle();
      if (selectionError) throw selectionError;
      if (savedSelection) {
        selection = { milkType: savedSelection.milk_type, vendorId: savedSelection.vendor_id };
        const halfVariantId = savedSelection.milk_type === "cow" ? "milk-cow-500ml" : savedSelection.milk_type === "buffalo" ? "milk-buffalo-500ml" : "milk-canteen-500ml";
        const { data: half } = await admin.from("product_variants").select("final_price_paise").eq("id", halfVariantId).maybeSingle();
        savingsPaise = Math.max(0, Math.round((half?.final_price_paise ?? 0) / 2));
      }
    }
    return NextResponse.json({
      success: true,
      data: { active: remaining > 0, remaining, selection, savingsPaise },
    }, { headers });
  } catch {
    // Before the guarded production migration, these tables do not exist.
    // Fail closed: never advertise an offer that cannot be redeemed.
    return NextResponse.json({ success: true, data: { active: false } }, { headers });
  }
}

export async function POST(request: Request) {
  if (!isServerSupabaseConfigured()) {
    return NextResponse.json({ success: false, error: "Offer service is temporarily unavailable." }, { status: 503, headers });
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ success: false, error: "Sign in to choose your complimentary milk." }, { status: 401, headers });
    }

    let body: unknown;
    try { body = await request.json(); }
    catch { return NextResponse.json({ success: false, error: "Invalid offer selection." }, { status: 400, headers }); }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: "Choose a milk type and vendor." }, { status: 400, headers });
    }
    const input = body as Record<string, unknown>;
    if ((input["milkType"] !== "cow" && input["milkType"] !== "buffalo" && input["milkType"] !== "canteen") ||
        typeof input["vendorId"] !== "string" ||
        !/^[a-z0-9-]{2,80}$/.test(input["vendorId"]) ||
        (input["milkType"] === "canteen" && input["vendorId"] !== "canteen-milk-centre")) {
      return NextResponse.json({ success: false, error: "Choose a valid milk type and its available supplier." }, { status: 400, headers });
    }

    const offerClient = supabase as unknown as SupabaseClient;
    const { error } = await offerClient.rpc("set_first_order_milk_offer_selection", {
      p_milk_type: input["milkType"],
      p_vendor_id: input["vendorId"],
    });
    if (error) {
      const expected = ["22023", "23514", "P0001", "42501"].includes(error.code ?? "");
      return NextResponse.json({
        success: false,
        error: expected ? error.message : "We couldn't save this offer selection. Please try again.",
      }, { status: expected ? 422 : 503, headers });
    }

    return NextResponse.json({ success: true, data: { milkType: input["milkType"], vendorId: input["vendorId"] } }, { headers });
  } catch (error) {
    console.error("[api/offers/first-order-milk] Selection failed:", error);
    return NextResponse.json({ success: false, error: "Offer service is temporarily unavailable." }, { status: 503, headers });
  }
}
