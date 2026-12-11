import {
  createRealtimeController,
  reconnectDelayMs,
  REALTIME_MAX_RETRIES,
  type LiveState,
  type RealtimeChannel,
  type RealtimeStatus,
  type RealtimeTarget,
} from "@/lib/realtime/subscription-controller";

export type OrderRealtimeStatus = RealtimeStatus;
export type OrderLiveState = LiveState;
export type OrderChannel = RealtimeChannel;
export type OrderRealtimeScope = "admin" | "customer";
export type OrderRealtimeTarget = RealtimeTarget & {
  event: "*";
  schema: "public";
  table: "orders";
};

export const ORDER_REALTIME_MAX_RETRIES = REALTIME_MAX_RETRIES;

export function orderChannelName(
  scope: OrderRealtimeScope,
  orderId?: string,
): string {
  return orderId
    ? `order-live-${scope}-${orderId}`
    : `order-live-${scope}-list`;
}

export function orderRealtimeTarget(orderId?: string): OrderRealtimeTarget {
  const target: OrderRealtimeTarget = {
    event: "*",
    schema: "public",
    table: "orders",
  };
  if (orderId) target.filter = `id=eq.${orderId}`;
  return target;
}

export function orderReconnectDelayMs(attempt: number): number {
  return reconnectDelayMs(attempt);
}

export function createOrderRealtimeController(
  options: Parameters<typeof createRealtimeController>[0],
) {
  return createRealtimeController(options);
}
