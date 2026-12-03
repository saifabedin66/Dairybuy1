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

import { transitionOrderAction } from "./actions";

const orderId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

describe("transitionOrderAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const rest = {
      rpc: vi.fn()
        .mockResolvedValueOnce({ data: [{ order_id: orderId }], error: null })
        .mockResolvedValueOnce({
          data: [{
            order_id: orderId,
            previous_status: "processing",
            resulting_status: "out_for_delivery",
            was_already_applied: false,
          }],
          error: null,
        }),
    };
    const supabase = {
      rest,
      rpc(name: string, args: Record<string, unknown>) {
        return this.rest.rpc(name, args);
      },
    };
    mocks.getAdminContext.mockResolvedValue({
      ok: true,
      supabase,
      user: { id: "primary-admin" },
    });
  });

  it("preserves the Supabase client receiver for assignment and status RPC calls", async () => {
    const formData = new FormData();
    formData.set("orderId", orderId);
    formData.set("currentStatus", "processing");
    formData.set("note", "");

    const result = await transitionOrderAction(
      { success: false, message: "" },
      formData,
    );

    expect(result).toMatchObject({
      success: true,
      resultingStatus: "out_for_delivery",
    });
    const context = await mocks.getAdminContext.mock.results[0].value;
    expect(context.supabase.rest.rpc).toHaveBeenNthCalledWith(
      1,
      "assign_cod_order_to_primary_admin",
      { p_order_id: orderId },
    );
    expect(context.supabase.rest.rpc).toHaveBeenNthCalledWith(
      2,
      "transition_one_time_cod_order",
      {
        p_order_id: orderId,
        p_next_status: "out_for_delivery",
        p_note: null,
      },
    );
  });
});
