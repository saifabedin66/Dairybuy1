import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAdminContext: vi.fn(),
  revalidatePath: vi.fn(),
  maybeSingle: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/services/admin-authorization", () => ({
  getAdminContext: mocks.getAdminContext,
}));
vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import { adminSubscriptionDeliveryAction } from "./actions";

const deliveryId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

function form(action: string, reason = "") {
  const data = new FormData();
  data.set("deliveryId", deliveryId);
  data.set("action", action);
  data.set("reason", reason);
  return data;
}

describe("adminSubscriptionDeliveryAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      maybeSingle: mocks.maybeSingle,
    };
    mocks.maybeSingle.mockResolvedValue({
      data: { id: deliveryId, status: "scheduled", subscription_id: "subscription-id" },
      error: null,
    });
    mocks.rpc.mockResolvedValue({ data: [{ delivery_status: "out_for_delivery" }], error: null });
    mocks.rpc.mockResolvedValue({ data: [{ delivery_status: "out_for_delivery" }], error: null });
    mocks.getAdminContext.mockResolvedValue({
      ok: true,
      user: { id: "primary-admin" },
      supabase: {
        from: vi.fn(() => query),
        rpc: mocks.rpc,
      },
    });
  });

  it("assigns and starts a subscription delivery in one atomic RPC", async () => {
    const result = await adminSubscriptionDeliveryAction(
      { success: false, message: "" },
      form("dispatch"),
    );
    expect(result).toMatchObject({ success: true });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "dispatch_subscription_delivery_as_primary_admin",
      { p_delivery_id: deliveryId },
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/subscription-deliveries");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/admin/subscription-deliveries/" + deliveryId,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/account/subscriptions");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/account/subscriptions/subscription-id");
  });

  it("completes a dispatched subscription through the guarded completion RPC", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({
      data: { id: deliveryId, status: "out_for_delivery" }, error: null,
    });
    const result = await adminSubscriptionDeliveryAction(
      { success: false, message: "" },
      form("complete"),
    );
    expect(result.success).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledWith("complete_subscription_delivery", {
      p_delivery_id: deliveryId,
    });
  });

  it("requires a failure reason and invokes the guarded failure RPC", async () => {
    const invalid = await adminSubscriptionDeliveryAction(
      { success: false, message: "" },
      form("fail"),
    );
    expect(invalid.success).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();

    const valid = await adminSubscriptionDeliveryAction(
      { success: false, message: "" },
      form("fail", "Customer unavailable at delivery address"),
    );
    expect(valid.success).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledWith("fail_subscription_delivery", {
      p_delivery_id: deliveryId,
      p_reason: "Customer unavailable at delivery address",
    });
  });

  it("rejects malformed IDs and stale terminal transitions before RPC", async () => {
    const malformed = new FormData();
    malformed.set("deliveryId", "not-a-uuid");
    malformed.set("action", "dispatch");
    const invalid = await adminSubscriptionDeliveryAction(
      { success: false, message: "" }, malformed,
    );
    expect(invalid.success).toBe(false);
    expect(mocks.getAdminContext).not.toHaveBeenCalled();

    mocks.maybeSingle.mockResolvedValueOnce({
      data: { id: deliveryId, status: "delivered" }, error: null,
    });
    const stale = await adminSubscriptionDeliveryAction(
      { success: false, message: "" }, form("dispatch"),
    );
    expect(stale.success).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("does not call an RPC when the shared Primary Admin guard denies access", async () => {
    mocks.getAdminContext.mockResolvedValueOnce({ ok: false, reason: "forbidden" });
    const result = await adminSubscriptionDeliveryAction(
      { success: false, message: "" }, form("dispatch"),
    );
    expect(result.success).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("maps database errors without exposing SQL details", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null, error: { code: "42501", message: "private database detail" },
    });
    const denied = await adminSubscriptionDeliveryAction(
      { success: false, message: "" }, form("dispatch"),
    );
    expect(denied.message).toBe("The database rejected this delivery action.");
    expect(denied.message).not.toContain("private");

    mocks.rpc.mockResolvedValueOnce({
      data: null, error: { code: "23514", message: "private transition detail" },
    });
    const stale = await adminSubscriptionDeliveryAction(
      { success: false, message: "" }, form("dispatch"),
    );
    expect(stale.message).toContain("transition is no longer valid");
    expect(stale.message).not.toContain("private");
  });
});
