import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createSupabaseServerClient: vi.fn(), isServerSupabaseConfigured: vi.fn(), rpc: vi.fn(), getUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
  isServerSupabaseConfigured: mocks.isServerSupabaseConfigured,
}));
import { POST } from "./route";

const input = {
  addressId: "address-1", deliverySlotId: "slot-1", startDate: "2026-11-22",
  planType: "7_day",
  items: [{ product_variant_id: "milk-cow-1l", vendor_id: "vendor-1", milk_type: "cow", quantity: 1, quantity_litres: 1 }],
};

describe("POST /api/subscriptions/quote", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isServerSupabaseConfigured.mockReturnValue(true);
    mocks.getUser.mockResolvedValue({ data: { user: { id: "customer-1" } }, error: null });
    mocks.rpc.mockResolvedValue({ data: { plan_type: "7_day", start_date: "2026-11-22", end_date: "2026-11-28", total_paise: 59500, subtotal_paise: 59500, discount_paise: 0, duration_days: 7, items: [{ price_per_delivery_paise: 8500, line_total_paise: 59500 }], address_snapshot: { phone: "private" }, delivery_slot_snapshot: { id: "slot-1" } }, error: null });
    mocks.createSupabaseServerClient.mockResolvedValue({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc });
  });

  it("requires a signed-in customer", async () => {
    mocks.getUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    const response = await POST(new Request("http://localhost/api/subscriptions/quote", { method: "POST", body: JSON.stringify(input) }));
    expect(response.status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([null, "not-an-item", ["nested-array"]])("rejects malformed line item shapes (%s)", async (malformedItem) => {
    const response = await POST(new Request("http://localhost/api/subscriptions/quote", {
      method: "POST", body: JSON.stringify({ ...input, items: [malformedItem] }),
    }));
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects blank address and delivery slot identifiers", async () => {
    const response = await POST(new Request("http://localhost/api/subscriptions/quote", {
      method: "POST", body: JSON.stringify({ ...input, addressId: " ", deliverySlotId: "" }),
    }));
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects impossible calendar dates before database pricing", async () => {
    const response = await POST(new Request("http://localhost/api/subscriptions/quote", {
      method: "POST", body: JSON.stringify({ ...input, startDate: "2026-02-30" }),
    }));
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects invalid quantities before database pricing", async () => {
    const response = await POST(new Request("http://localhost/api/subscriptions/quote", { method: "POST", body: JSON.stringify({ ...input, items: [{ ...input.items[0], quantity_litres: 0.75 }] }) }));
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("uses the authenticated database quote as the only price source", async () => {
    const response = await POST(new Request("http://localhost/api/subscriptions/quote", { method: "POST", body: JSON.stringify(input) }));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.data.total_paise).toBe(59500);
    expect(body.data.items[0].price_per_delivery_paise).toBe(8500);
    expect(body.data).not.toHaveProperty("address_snapshot");
    expect(body.data).not.toHaveProperty("delivery_slot_snapshot");
    expect(mocks.rpc).toHaveBeenCalledWith("quote_subscription", expect.objectContaining({
      p_address_id: "address-1", p_delivery_slot_id: "slot-1", p_plan_type: "7_day",
    }));
  });
});
