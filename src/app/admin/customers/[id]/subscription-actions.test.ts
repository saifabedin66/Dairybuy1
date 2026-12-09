import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAdminContext: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn((path: string) => { throw new Error("NEXT_REDIRECT:" + path); }),
  maybeSingle: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/services/admin-authorization", () => ({ getAdminContext: mocks.getAdminContext }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

import { manageAdminCustomerSubscriptionAction } from "./subscription-actions";

const customerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const subscriptionId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function form(operation: string, reason = "") {
  const data = new FormData();
  data.set("customer_id", customerId);
  data.set("subscription_id", subscriptionId);
  data.set("operation", operation);
  data.set("reason", reason);
  return data;
}

function redirectPath() {
  const call = mocks.redirect.mock.calls.at(-1);
  return call?.[0] as string;
}

describe("manageAdminCustomerSubscriptionAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      maybeSingle: mocks.maybeSingle,
    };
    mocks.maybeSingle.mockResolvedValue({ data: { id: subscriptionId, status: "active" }, error: null });
    mocks.rpc.mockResolvedValue({ data: [{ was_replayed: false }], error: null });
    mocks.getAdminContext.mockResolvedValue({
      ok: true,
      supabase: { from: vi.fn(() => query), rpc: mocks.rpc },
    });
  });

  it("rejects malformed identifiers and unsupported actions before database access", async () => {
    const data = form("erase");
    data.set("subscription_id", "invalid");
    await expect(manageAdminCustomerSubscriptionAction(data)).rejects.toThrow("NEXT_REDIRECT:");
    expect(mocks.getAdminContext).not.toHaveBeenCalled();
  });

  it("requires a reason before cancellation", async () => {
    await expect(manageAdminCustomerSubscriptionAction(form("cancel"))).rejects.toThrow("NEXT_REDIRECT:");
    expect(redirectPath()).toContain("invalid#subscription-history");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("requires the shared Primary Admin authorization guard", async () => {
    mocks.getAdminContext.mockResolvedValueOnce({ ok: false, reason: "forbidden" });
    await expect(manageAdminCustomerSubscriptionAction(form("pause"))).rejects.toThrow("NEXT_REDIRECT:");
    expect(redirectPath()).toContain("denied#subscription-history");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("checks subscription ownership and only allows active subscriptions to pause", async () => {
    await manageAdminCustomerSubscriptionAction(form("pause")).catch(() => undefined);
    expect(mocks.rpc).toHaveBeenCalledWith("pause_subscription", { p_subscription_id: subscriptionId });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/subscription-deliveries");
    expect(redirectPath()).toContain("success#subscription-history");
  });

  it("rejects stale lifecycle transitions before calling the RPC", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: { id: subscriptionId, status: "completed" }, error: null });
    await expect(manageAdminCustomerSubscriptionAction(form("pause"))).rejects.toThrow("NEXT_REDIRECT:");
    expect(redirectPath()).toContain("stale#subscription-history");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("passes the required cancellation reason to the guarded lifecycle RPC", async () => {
    await manageAdminCustomerSubscriptionAction(form("cancel", "Customer requested cancellation")).catch(() => undefined);
    expect(mocks.rpc).toHaveBeenCalledWith("cancel_subscription", {
      p_subscription_id: subscriptionId,
      p_reason: "Customer requested cancellation",
    });
  });

  it("maps delivery cutoff and policy failures to a safe user message", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "23514", message: "private db detail" } });
    await expect(manageAdminCustomerSubscriptionAction(form("pause"))).rejects.toThrow("NEXT_REDIRECT:");
    expect(redirectPath()).toContain("policy#subscription-history");
    expect(redirectPath()).not.toContain("private");
  });
});
