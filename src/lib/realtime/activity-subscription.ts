import {
  createRealtimeController,
  reconnectDelayMs,
  REALTIME_MAX_RETRIES,
  type LiveState,
  type RealtimeChannel,
  type RealtimeStatus,
  type RealtimeTarget,
} from "@/lib/realtime/subscription-controller";

export type ActivityRealtimeStatus = RealtimeStatus;
export type ActivityLiveState = LiveState;
export type ActivityRealtimeTarget = RealtimeTarget & {
  event: "INSERT";
  schema: "public";
  table: "customer_activity_events";
};
export type ActivityChannel = RealtimeChannel;

export const ACTIVITY_REALTIME_MAX_RETRIES = REALTIME_MAX_RETRIES;

export function activityChannelName(userId?: string): string {
  return userId
    ? `admin-customer-activity-${userId}`
    : "admin-customer-activity-live";
}

export function activityRealtimeTarget(
  userId?: string,
): ActivityRealtimeTarget {
  const target: ActivityRealtimeTarget = {
    event: "INSERT",
    schema: "public",
    table: "customer_activity_events",
  };
  if (userId) target.filter = `user_id=eq.${userId}`;
  return target;
}

export function activityReconnectDelayMs(attempt: number): number {
  return reconnectDelayMs(attempt);
}

export function createActivityRealtimeController(
  options: Parameters<typeof createRealtimeController>[0],
) {
  return createRealtimeController(options);
}
