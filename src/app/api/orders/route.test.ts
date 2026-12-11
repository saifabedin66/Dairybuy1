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

import { GET, POST } from "./route";

function request(body: unknown) {
  return new Request("http://localhost/api/orders", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const validBody = {
  addressId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  deliverySlotId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  deliveryDate: "2026-11-15",
  idempotencyKey: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  deliveryNotes: "Ring the bell",
};

describe("POST /api/orders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isServerSupabaseConfigured.mockReturnValue(true);
    mocks.rpc.mockResolvedValue({
      data: [{
        order_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        order_number: "DBY-20261115-00000001",
        total_paise: 35800,
        wallet_applied_paise: 0,
        was_replayed: false,
      }],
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

  it("fails closed when Supabase is not configured or the customer is anonymous", async () => {
    mocks.isServerSupabaseConfigured.mockReturnValue(false);
    const unavailable = await POST(request(validBody));
    expect(unavailable.status).toBe(503);

    mocks.isServerSupabaseConfigured.mockReturnValue(true);
    mocks.createSupabaseServerClient.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
      rpc: mocks.rpc,
    });
    const anonymous = await POST(request(validBody));
    expect(anonymous.status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects malformed checkout identifiers and delivery date", async () => {
    const response = await POST(request({ ...validBody, addressId: "not-a-uuid", deliveryDate: "2026-02-31" }));
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("accepts deterministic database UUIDs for seeded delivery slots", async () => {
    const seededSlotId = "00000000-0000-0000-0000-000000000011";
    const response = await POST(request({ ...validBody, deliverySlotId: seededSlotId }));

    expect(response.status).toBe(201);
    expect(mocks.rpc).toHaveBeenCalledWith("create_cod_order_with_wallet", expect.objectContaining({
      p_delivery_slot_id: seededSlotId,
    }));
  });

  it("sends only the approved checkout fields to the transactional COD RPC", async () => {
    const response = await POST(request({
      ...validBody,
      customerId: "spoofed-customer",
      totalPaise: 1,
      paymentMethod: "razorpay",
      paymentStatus: "captured",
      orderStatus: "delivered",
      stock: 999,
    }));
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.rpc).toHaveBeenCalledWith("create_cod_order_with_wallet", {
      p_address_id: validBody.addressId,
      p_delivery_slot_id: validBody.deliverySlotId,
      p_delivery_date: validBody.deliveryDate,
      p_idempotency_key: validBody.idempotencyKey,
      p_delivery_notes: validBody.deliveryNotes,
      p_use_wallet: false,
    });
    expect(mocks.revalidateAdminOrderSurfaces).toHaveBeenCalledWith(
      "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    );
    expect(mocks.revalidateCustomerOrderSurfaces).toHaveBeenCalledWith(
      "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    );
    expect(payload).toMatchObject({
      success: true,
      data: {
        orderId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        orderNumber: "DBY-20261115-00000001",
        totalPaise: 35800,
        paymentMethod: "cod",
        paymentStatus: "pending",
        walletAppliedPaise: 0,
        status: "pending_confirmation",
        replayed: false,
      },
    });
    expect(JSON.stringify(payload)).not.toContain("razorpay");
  });

  it("returns the same idempotent order as HTTP 200 on a replay", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: [{
        order_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        order_number: "DBY-20261115-00000001",
        total_paise: 35800,
        wallet_applied_paise: 0,
        was_replayed: true,
      }],
      error: null,
    });
    const response = await POST(request(validBody));
    const payload = await response.json();
    expect(response.status).toBe(200);
    expect(payload.data.replayed).toBe(true);
  });

  it("passes wallet opt-in only as a boolean and returns the applied credit", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: [{
        order_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        order_number: "DBY-20261115-00000001",
        total_paise: 15800,
        wallet_applied_paise: 20000,
        was_replayed: false,
      }],
      error: null,
    });
    const response = await POST(request({ ...validBody, useWallet: true }));
    const payload = await response.json();
    expect(response.status).toBe(201);
    expect(mocks.rpc).toHaveBeenCalledWith("create_cod_order_with_wallet", expect.objectContaining({
      p_use_wallet: true,
    }));
    expect(payload.data).toMatchObject({
      totalPaise: 15800,
      walletAppliedPaise: 20000,
      paymentStatus: "pending",
    });
  });

  it("maps business-rule rejection to 422 and hides unexpected database errors", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "23514", message: "Insufficient stock" } });
    const rejected = await POST(request(validBody));
    expect(rejected.status).toBe(422);
    expect((await rejected.json()).error).toBe("Insufficient stock");

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "internal detail" } });
    const failed = await POST(request(validBody));
    expect(failed.status).toBe(503);
    expect((await failed.json()).error).not.toContain("internal detail");
  });
});

function orderHistoryClient(
  rows: unknown[],
  error: { message: string } | null = null,
  onSelect?: (columns: string) => void,
) {
  const builder = {
    select: (columns: string) => {
      onSelect?.(columns);
      return builder;
    },
    eq: () => builder,
    order: () => builder,
    limit: () => Promise.resolve({ data: rows, error }),
  };
  return builder;
}

describe("GET /api/orders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isServerSupabaseConfigured.mockReturnValue(true);
  });

  it("fails closed without configuration or authentication", async () => {
    mocks.isServerSupabaseConfigured.mockReturnValue(false);
    expect((await GET()).status).toBe(503);

    mocks.isServerSupabaseConfigured.mockReturnValue(true);
    mocks.createSupabaseServerClient.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }) },
    });
    expect((await GET()).status).toBe(401);
  });

  it("returns the customer order history including wallet credit", async () => {
    const selectSpy = vi.fn();
    const rows = [{ id: "order-1", wallet_applied_paise: 20000 }];
    mocks.createSupabaseServerClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "authenticated-customer" } },
          error: null,
        }),
      },
      from: () => orderHistoryClient(rows, null, selectSpy),
    });

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(selectSpy.mock.calls[0]?.[0]).toContain("wallet_applied_paise");
    expect((await response.json()).data.orders).toEqual(rows);
  });

  it("returns 503 when the history read fails", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "authenticated-customer" } },
          error: null,
        }),
      },
      from: () => orderHistoryClient([], { message: "boom" }),
    });

    expect((await GET()).status).toBe(503);
  });
});
