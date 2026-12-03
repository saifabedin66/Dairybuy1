import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAdminContext: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/services/admin-authorization", () => ({
  getAdminContext: mocks.getAdminContext,
}));
vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import { adminSubscriptionDeliveryAction } from "./actions";

const deliveryId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const rpc = vi.fn();

function form(action: string) {
  const data = new FormData();
  data.set("deliveryId", deliveryId);
  data.set("action", action);
  return data;
}

describe("adminSubscriptionDeliveryAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: deliveryId, status: "scheduled" },
        error: null,
      }),
    };
    rpc.mockResolvedValue({ data: [{ delivery_status: "out_for_delivery" }], error: null });
    mocks.getAdminContext.mockResolvedValue({
      ok: true,
      user: { id: "primary-admin" },
      supabase: {
        from: vi.fn(() => query),
        rpc,
      },
    });
  });

  it("assigns and starts a subscription delivery in one atomic RPC", async () => {
    const result = await adminSubscriptionDeliveryAction(
      { success: false, message: "" },
      form("dispatch"),
    );

    expect(result).toMatchObject({ success: true });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith(
      "dispatch_subscription_delivery_as_primary_admin",
      { p_delivery_id: deliveryId },
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/subscription-deliveries");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/admin/subscription-deliveries/" + deliveryId,
    );
  });

  it("does not start a second RPC when the atomic dispatch is rejected", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "23514" } });

    const result = await adminSubscriptionDeliveryAction(
      { success: false, message: "" },
      form("dispatch"),
    );

    expect(result.success).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
