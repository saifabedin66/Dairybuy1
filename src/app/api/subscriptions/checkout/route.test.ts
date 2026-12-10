import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createSupabaseServerClient: vi.fn(), isServerSupabaseConfigured: vi.fn(), rpc: vi.fn(), getUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
  isServerSupabaseConfigured: mocks.isServerSupabaseConfigured,
}));
import { POST } from "./route";

const input = {
  addressId: "address-1", deliverySlotId: "slot-1", startDate: "2026-11-22",
  planType: "7_day", paymentMode: "cod", idempotencyKey: "b2a0c3a2-5a11-4d5a-9c90-32b5bb84c01d", expectedTotalPaise: 59500,
  items: [{ product_variant_id: "milk-cow-1l", vendor_id: "vendor-1", milk_type: "cow", quantity: 1, quantity_litres: 1 }],
};

describe("POST /api/subscriptions/checkout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isServerSupabaseConfigured.mockReturnValue(true);
    mocks.getUser.mockResolvedValue({ data: { user: { id: "customer-1" } }, error: null });
    mocks.rpc.mockResolvedValue({ data: [{ subscription_id: "sub-1", subscription_number: "DBY-SUB-1", payment_id: "pay-1", amount_paise: 59500, subscription_status: "active", was_replayed: false }], error: null });
    mocks.createSupabaseServerClient.mockResolvedValue({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc });
  });

  it("rejects blank identifiers and impossible calendar dates", async () => {
    const response = await POST(new Request("http://localhost/api/subscriptions/checkout", {
      method: "POST", body: JSON.stringify({ ...input, addressId: "", startDate: "2026-02-30" }),
    }));
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects blank product and vendor identifiers", async () => {
    const response = await POST(new Request("http://localhost/api/subscriptions/checkout", {
      method: "POST",
      body: JSON.stringify({ ...input, items: [{ ...input.items[0], product_variant_id: " ", vendor_id: "" }] }),
    }));
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects malformed line item shapes", async () => {
    const response = await POST(new Request("http://localhost/api/subscriptions/checkout", {
      method: "POST", body: JSON.stringify({ ...input, items: [null] }),
    }));
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects missing or malformed idempotency keys", async () => {
    const response = await POST(new Request("http://localhost/api/subscriptions/checkout", { method: "POST", body: JSON.stringify({ ...input, idempotencyKey: "not-a-uuid" }) }));
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects prepaid mode before calling the database RPC", async () => {
    const response = await POST(new Request("http://localhost/api/subscriptions/checkout", {
      method: "POST",
      body: JSON.stringify({ ...input, paymentMode: "prepaid" }),
    }));
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("supports explicit COD mode without changing the checkout contract", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: [{ subscription_id: "sub-2", subscription_number: "DBY-SUB-2", payment_id: "pay-2", amount_paise: 59500, subscription_status: "active", was_replayed: false }], error: null });
    const response = await POST(new Request("http://localhost/api/subscriptions/checkout", { method: "POST", body: JSON.stringify({ ...input, paymentMode: "cod" }) }));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.data.status).toBe("active");
    expect(mocks.rpc).toHaveBeenCalledWith("create_subscription_checkout", expect.objectContaining({ p_payment_mode: "cod", p_expected_total_paise: 59500 }));
  });
});
