import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  isServerSupabaseConfigured: vi.fn(),
  rpc: vi.fn(),
  revalidateAdminOrderSurfaces: vi.fn(),
  revalidateCustomerOrderSurfaces: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
  isServerSupabaseConfigured: mocks.isServerSupabaseConfigured,
}));

vi.mock("@/lib/services/order-revalidation", () => ({
  revalidateAdminOrderSurfaces: mocks.revalidateAdminOrderSurfaces,
  revalidateCustomerOrderSurfaces: mocks.revalidateCustomerOrderSurfaces,
}));

import { POST } from "./route";

const orderId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const context = { params: Promise.resolve({ id: orderId }) };

describe("POST /api/orders/[id]/confirm-delivery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isServerSupabaseConfigured.mockReturnValue(true);
    mocks.rpc.mockResolvedValue({
      data: [{ order_id: orderId, resulting_status: "delivered", was_already_applied: false }],
      error: null,
    });
    mocks.createSupabaseServerClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "authenticated-customer" } },
          error: null,
        }),
      },
      rpc: mocks.rpc,
    });
  });

  it("requires configuration and an authenticated customer", async () => {
    mocks.isServerSupabaseConfigured.mockReturnValue(false);
    expect((await POST(new Request("http://localhost"), context)).status).toBe(503);

    mocks.isServerSupabaseConfigured.mockReturnValue(true);
    mocks.createSupabaseServerClient.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
      rpc: mocks.rpc,
    });
    expect((await POST(new Request("http://localhost"), context)).status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects malformed order IDs without calling the database", async () => {
    const response = await POST(new Request("http://localhost"), { params: Promise.resolve({ id: "bad-id" }) });
    expect(response.status).toBe(404);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("confirms delivery with only the delivered transition and invalidates both surfaces", async () => {
    const response = await POST(new Request("http://localhost"), context);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.rpc).toHaveBeenCalledWith("transition_one_time_cod_order", {
      p_order_id: orderId,
      p_next_status: "delivered",
      p_note: null,
    });
    expect(mocks.revalidateAdminOrderSurfaces).toHaveBeenCalledWith(orderId);
    expect(mocks.revalidateCustomerOrderSurfaces).toHaveBeenCalledWith(orderId);
    expect(await response.json()).toMatchObject({
      success: true,
      data: { orderId, status: "delivered", alreadyDelivered: false },
    });
  });

  it("hides foreign or unknown orders as not found", async () => {
    for (const code of ["P0002", "42501"]) {
      mocks.rpc.mockResolvedValueOnce({ data: null, error: { code, message: "denied" } });
      const response = await POST(new Request("http://localhost"), context);
      expect(response.status).toBe(404);
      expect((await response.json()).error).toBe("Order not found.");
    }
  });

  it("maps invalid transitions to 409 and invalid input to 400", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "23514", message: "Invalid transition" } });
    expect((await POST(new Request("http://localhost"), context)).status).toBe(409);

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "22023", message: "Bad input" } });
    expect((await POST(new Request("http://localhost"), context)).status).toBe(400);
  });

  it("hides unexpected database errors", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "internal detail" } });
    const response = await POST(new Request("http://localhost"), context);
    expect(response.status).toBe(503);
    expect((await response.json()).error).not.toContain("internal detail");
  });

  it("treats an already-delivered order as idempotent success", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: [{ order_id: orderId, resulting_status: "delivered", was_already_applied: true }],
      error: null,
    });
    const response = await POST(new Request("http://localhost"), context);
    expect(response.status).toBe(200);
    expect((await response.json()).data.alreadyDelivered).toBe(true);
  });
});
