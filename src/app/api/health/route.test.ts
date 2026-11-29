import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  areDatabaseIntegrationsHealthy: vi.fn(),
  checkDatabaseIntegrations: vi.fn(),
  createSupabaseServerClient: vi.fn(),
  isServerSupabaseConfigured: vi.fn(),
}));

vi.mock("@/lib/services/database-health", () => ({
  areDatabaseIntegrationsHealthy: mocks.areDatabaseIntegrationsHealthy,
  checkDatabaseIntegrations: mocks.checkDatabaseIntegrations,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
  isServerSupabaseConfigured: mocks.isServerSupabaseConfigured,
}));

import { GET } from "./route";

describe("GET /api/health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env["CRON_SECRET"] = "test-cron-secret";
    mocks.isServerSupabaseConfigured.mockReturnValue(true);
    mocks.createSupabaseServerClient.mockResolvedValue({});
    mocks.checkDatabaseIntegrations.mockResolvedValue({
      database: { status: "ok", count: 1 },
    });
    mocks.areDatabaseIntegrationsHealthy.mockReturnValue(true);
  });

  it("reports healthy only when database integrations and scheduler secret are configured", async () => {
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe("healthy");
    expect(body.supabase.databaseIntegrationActive).toBe(true);
    expect(body.scheduler.cronSecretConfigured).toBe(true);
  });

  it("fails the production readiness check when CRON_SECRET is missing", async () => {
    delete process.env["CRON_SECRET"];

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.status).toBe("degraded");
    expect(body.supabase.databaseIntegrationActive).toBe(true);
    expect(body.scheduler.cronSecretConfigured).toBe(false);
  });

  it("fails closed when Supabase credentials are not configured", async () => {
    mocks.isServerSupabaseConfigured.mockReturnValue(false);

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.supabase.credentialsConfigured).toBe(false);
    expect(body.scheduler.cronSecretConfigured).toBe(true);
    expect(mocks.createSupabaseServerClient).not.toHaveBeenCalled();
  });
});
