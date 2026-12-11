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
    expect(body.scheduler).toEqual({ cronSecretConfigured: true });
    expect(JSON.stringify(body)).not.toContain("test-cron-secret");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("fails readiness when CRON_SECRET is missing without exposing a secret value", async () => {
    delete process.env["CRON_SECRET"];

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.status).toBe("degraded");
    expect(body.supabase.databaseIntegrationActive).toBe(true);
    expect(body.scheduler).toEqual({ cronSecretConfigured: false });
    expect(JSON.stringify(body)).not.toContain("test-cron-secret");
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

  it("fails readiness when a database integration probe is unhealthy", async () => {
    mocks.checkDatabaseIntegrations.mockResolvedValue({
      database: { status: "error", count: null },
    });
    mocks.areDatabaseIntegrationsHealthy.mockReturnValue(false);

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.status).toBe("degraded");
    expect(body.supabase.databaseIntegrationActive).toBe(false);
    expect(body.scheduler.cronSecretConfigured).toBe(true);
  });
});
