import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const headers = { "Cache-Control": "no-store" };

function getKolkataDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values["year"]}-${values["month"]}-${values["day"]}`;
}

function isAuthorized(request: Request, secret: string): boolean {
  const authorization = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(authorization);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function GET(request: Request) {
  const secret = process.env["CRON_SECRET"];
  if (!secret) {
    console.error("[cron/subscription-deliveries] CRON_SECRET is not configured");
    return NextResponse.json({ success: false, error: "Scheduler is not configured." }, { status: 503, headers });
  }
  if (!isAuthorized(request, secret)) {
    return NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401, headers });
  }

  const deliveryDate = getKolkataDate();
  try {
    const supabase = createSupabaseServiceRoleClient();
    // Use the public service-role-only wrapper: the private schema is intentionally
    // absent from PostgREST's exposed schemas.
    const { data, error } = await supabase.rpc("generate_subscription_deliveries", {
      p_delivery_date: deliveryDate,
    });
    if (error) {
      console.error("[cron/subscription-deliveries] generation failed", {
        deliveryDate,
        code: error.code,
        message: error.message,
      });
      return NextResponse.json({ success: false, deliveryDate, error: "Delivery generation failed." }, { status: 500, headers });
    }

    const result = data?.[0];
    if (!result) {
      console.error("[cron/subscription-deliveries] generator returned no result", { deliveryDate });
      return NextResponse.json({ success: false, deliveryDate, error: "Delivery generation returned no result." }, { status: 500, headers });
    }

    console.info("[cron/subscription-deliveries] completed", {
      deliveryDate,
      generatedCount: result.generated_count,
      skippedCount: result.skipped_count,
      replayedCount: result.replayed_count,
    });
    return NextResponse.json({
      success: true,
      deliveryDate,
      generatedCount: result.generated_count,
      skippedCount: result.skipped_count,
      replayedCount: result.replayed_count,
    }, { headers });
  } catch (error) {
    console.error("[cron/subscription-deliveries] unexpected failure", {
      deliveryDate,
      message: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json({ success: false, deliveryDate, error: "Delivery generation failed." }, { status: 500, headers });
  }
}
