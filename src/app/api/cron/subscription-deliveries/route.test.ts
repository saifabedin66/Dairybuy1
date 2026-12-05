import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createSupabaseServiceRoleClient: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseServiceRoleClient: mocks.createSupabaseServiceRoleClient,
}));
import { GET } from "./route";

describe("GET /api/cron/subscription-deliveries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env["CRON_SECRET"] = "test-cron-secret";
    mocks.rpc.mockResolvedValue({
      data: [{ generated_count: 3, skipped_count: 1, replayed_count: 2 }],
      error: null,
    });
    mocks.createSupabaseServiceRoleClient.mockReturnValue({ rpc: mocks.rpc });
  });

  it("rejects requests without the cron bearer token", async () => {
    const response = await GET(new Request("http://localhost/api/cron/subscription-deliveries"));
    expect(response.status).toBe(401);
    expect(mocks.createSupabaseServiceRoleClient).not.toHaveBeenCalled();
  });

  it("rejects an incorrect cron bearer token", async () => {
    const response = await GET(new Request("http://localhost/api/cron/subscription-deliveries", {
      headers: { authorization: "Bearer wrong-secret" },
    }));
    expect(response.status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns generator counts and invokes the service-role RPC for Kolkata's current date", async () => {
    const response = await GET(new Request("http://localhost/api/cron/subscription-deliveries", {
      headers: { authorization: "Bearer test-cron-secret" },
    }));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toMatchObject({ success: true, generatedCount: 3, skippedCount: 1, replayedCount: 2 });
    expect(body.deliveryDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(mocks.rpc).toHaveBeenCalledWith("generate_subscription_deliveries", {
      p_delivery_date: body.deliveryDate,
    });
  });

  it("returns a retryable server error when the generator fails", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "database unavailable" } });
    const response = await GET(new Request("http://localhost/api/cron/subscription-deliveries", {
      headers: { authorization: "Bearer test-cron-secret" },
    }));
    expect(response.status).toBe(500);
    expect((await response.json()).success).toBe(false);
  });

  it("fails closed when the generator returns no result row", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: [], error: null });
    const response = await GET(new Request("http://localhost/api/cron/subscription-deliveries", {
      headers: { authorization: "Bearer test-cron-secret" },
    }));
    expect(response.status).toBe(500);
    expect((await response.json()).success).toBe(false);
  });

  it("returns a retryable server error when the generator promise throws", async () => {
    mocks.rpc.mockRejectedValueOnce(new Error("network unavailable"));
    const response = await GET(new Request("http://localhost/api/cron/subscription-deliveries", {
      headers: { authorization: "Bearer test-cron-secret" },
    }));
    expect(response.status).toBe(500);
    expect((await response.json()).success).toBe(false);
  });

  it("fails closed when CRON_SECRET is missing", async () => {
    delete process.env["CRON_SECRET"];
    const response = await GET(new Request("http://localhost/api/cron/subscription-deliveries", {
      headers: { authorization: "Bearer test-cron-secret" },
    }));
    expect(response.status).toBe(503);
    expect(mocks.createSupabaseServiceRoleClient).not.toHaveBeenCalled();
  });
});
