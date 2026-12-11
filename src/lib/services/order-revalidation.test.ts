import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ revalidatePath: vi.fn() }));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import {
  revalidateAdminOrderSurfaces,
  revalidateCustomerOrderSurfaces,
} from "./order-revalidation";

describe("order revalidation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("invalidates the admin dashboard, queue and detail", () => {
    revalidateAdminOrderSurfaces("order-1");

    expect(mocks.revalidatePath.mock.calls.map(([path]) => path)).toEqual([
      "/admin",
      "/admin/orders",
      "/admin/orders/order-1",
    ]);
  });

  it("invalidates the customer list and detail", () => {
    revalidateCustomerOrderSurfaces("order-1");

    expect(mocks.revalidatePath.mock.calls.map(([path]) => path)).toEqual([
      "/account/orders",
      "/orders/order-1",
    ]);
  });

  it("skips detail paths when no order id is known", () => {
    revalidateAdminOrderSurfaces();
    revalidateCustomerOrderSurfaces();

    expect(mocks.revalidatePath.mock.calls.map(([path]) => path)).toEqual([
      "/admin",
      "/admin/orders",
      "/account/orders",
    ]);
  });
});
