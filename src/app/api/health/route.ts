import { NextResponse } from "next/server";
import {
  areDatabaseIntegrationsHealthy,
  checkDatabaseIntegrations,
} from "@/lib/services/database-health";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  // Expose only configuration presence, never the secret itself. This lets the
  // production health workflow detect a missing scheduler credential safely.
  const scheduler = {
    cronSecretConfigured: Boolean(process.env["CRON_SECRET"]),
  };

  if (!isServerSupabaseConfigured()) {
    return NextResponse.json(
      {
        status: "degraded",
        phase: "Phase 3 — Database Integration",
        supabase: {
          credentialsConfigured: false,
          databaseIntegrationActive: false,
          checks: null,
        },
        scheduler,
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers },
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const checks = await checkDatabaseIntegrations(supabase);
    const databaseHealthy = areDatabaseIntegrationsHealthy(checks);
    const ready = databaseHealthy && scheduler.cronSecretConfigured;

    return NextResponse.json(
      {
        status: ready ? "healthy" : "degraded",
        phase: "Phase 3 — Database Integration",
        businessModel: "Centrally managed dairy delivery service",
        launchArea: "Topsia, Kolkata",
        timezone: "Asia/Kolkata",
        currency: "INR (integer paise storage)",
        supabase: {
          credentialsConfigured: true,
          databaseIntegrationActive: databaseHealthy,
          dataSource: "Supabase (RLS-protected publishable/anon access)",
          checks,
        },
        scheduler,
        timestamp: new Date().toISOString(),
      },
      { status: ready ? 200 : 503, headers },
    );
  } catch (error) {
    console.error("[api/health] Database integration health check failed:", error);
    return NextResponse.json(
      {
        status: "degraded",
        phase: "Phase 3 — Database Integration",
        supabase: {
          credentialsConfigured: true,
          databaseIntegrationActive: false,
          checks: null,
        },
        scheduler,
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers },
    );
  }
}
