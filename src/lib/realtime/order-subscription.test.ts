import { describe, expect, it } from "vitest";
import {
  orderChannelName,
  orderRealtimeTarget,
  orderReconnectDelayMs,
} from "./order-subscription";

describe("orderChannelName", () => {
  it("separates admin and customer list channels", () => {
    expect(orderChannelName("admin")).toBe("order-live-admin-list");
    expect(orderChannelName("customer")).toBe("order-live-customer-list");
  });

  it("scopes detail channels by order id", () => {
    expect(orderChannelName("admin", "order-1")).toBe(
      "order-live-admin-order-1",
    );
    expect(orderChannelName("customer", "order-1")).toBe(
      "order-live-customer-order-1",
    );
  });
});

describe("orderRealtimeTarget", () => {
  it("watches all changes on orders for list pages", () => {
    expect(orderRealtimeTarget()).toEqual({
      event: "*",
      schema: "public",
      table: "orders",
    });
  });

  it("filters by id for detail pages", () => {
    expect(orderRealtimeTarget("order-1")).toEqual({
      event: "*",
      schema: "public",
      table: "orders",
      filter: "id=eq.order-1",
    });
  });
});

describe("orderReconnectDelayMs", () => {
  it("uses the shared capped exponential backoff", () => {
    expect(orderReconnectDelayMs(0)).toBe(1000);
    expect(orderReconnectDelayMs(2)).toBe(4000);
    expect(orderReconnectDelayMs(20)).toBe(30_000);
  });
});
