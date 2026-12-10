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
type RpcResult = {
  data: unknown;
  error: { code?: string } | null;
};
let rpcSpy: (name: string, args: Record<string, unknown>) => Promise<RpcResult>;

function form(status = "processing") {
  const formData = new FormData();
  formData.set("orderId", orderId);
  formData.set("currentStatus", status);
  formData.set("note", "");
  return formData;
}

describe("transitionOrderAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpcSpy = vi.fn().mockResolvedValue({
      data: [{
        order_id: orderId,
        previous_status: "processing",
        resulting_status: "out_for_delivery",
        was_already_applied: false,
        delivery_assignment_id: "assignment-id",
        assignment_order_id: "assignment-order-id",
        assignment_was_replayed: false,
      }],
      error: null,
    });
    const supabase = {
      rest: { rpc: (...args: [string, Record<string, unknown>]) => rpcSpy(...args) },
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

  it("dispatches and assigns a one-time COD order in one atomic RPC and refreshes customer order views", async () => {
    const result = await transitionOrderAction(
      { success: false, message: "" },
      form(),
    );

    expect(result).toMatchObject({
      success: true,
      resultingStatus: "out_for_delivery",
    });
    expect(rpcSpy).toHaveBeenCalledTimes(1);
    expect(rpcSpy).toHaveBeenCalledWith(
      "dispatch_one_time_cod_order_as_primary_admin",
      { p_order_id: orderId, p_note: null },
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/orders");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/orders/" + orderId);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/account/orders");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/orders/" + orderId);
  });

  it("uses the regular guarded transition RPC for non-dispatch status changes", async () => {
    rpcSpy = vi.fn().mockResolvedValue({
      data: [{
        order_id: orderId,
        previous_status: "confirmed",
        resulting_status: "processing",
        was_already_applied: false,
      }],
      error: null,
    });
    mocks.getAdminContext.mockImplementation(async () => ({
      ok: true,
      user: { id: "primary-admin" },
      supabase: {
        rpc: (name: string, args: Record<string, unknown>) => rpcSpy(name, args),
      },
    }));

    const result = await transitionOrderAction(
      { success: false, message: "" },
      form("confirmed"),
    );

    expect(result).toMatchObject({ success: true, resultingStatus: "processing" });
    expect(rpcSpy).toHaveBeenCalledTimes(1);
    expect(rpcSpy).toHaveBeenCalledWith("transition_one_time_cod_order", {
      p_order_id: orderId,
      p_next_status: "processing",
      p_note: null,
    });
  });

  it("does not issue a second state mutation when atomic dispatch is rejected", async () => {
    rpcSpy = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "23514" },
    });
    mocks.getAdminContext.mockImplementation(async () => ({
      ok: true,
      user: { id: "primary-admin" },
      supabase: {
        rpc: (name: string, args: Record<string, unknown>) => rpcSpy(name, args),
      },
    }));

    const result = await transitionOrderAction(
      { success: false, message: "" },
      form(),
    );

    expect(result.success).toBe(false);
    expect(rpcSpy).toHaveBeenCalledTimes(1);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
