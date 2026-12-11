export type ActivityRealtimeStatus =
  | "SUBSCRIBED"
  | "CHANNEL_ERROR"
  | "TIMED_OUT"
  | "CLOSED";

export type ActivityLiveState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "unavailable";

export type ActivityRealtimeTarget = {
  event: "INSERT";
  schema: "public";
  table: "customer_activity_events";
  filter?: string;
};

export type ActivityChannel = {
  subscribe: (onStatus: (status: ActivityRealtimeStatus) => void) => unknown;
  remove: () => void;
};

type TimerHandle = unknown;

export const ACTIVITY_REALTIME_MAX_RETRIES = 5;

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
  const safeAttempt = Math.max(0, Math.min(Math.floor(attempt), 8));
  return Math.min(1000 * 2 ** safeAttempt, 30_000);
}

export type ActivityRealtimeControllerOptions = {
  channelName: string;
  target: ActivityRealtimeTarget;
  createChannel: (
    name: string,
    target: ActivityRealtimeTarget,
  ) => ActivityChannel;
  onState: (state: ActivityLiveState) => void;
  setTimeoutFn?: (callback: () => void, ms: number) => TimerHandle;
  clearTimeoutFn?: (handle: TimerHandle) => void;
  maxRetries?: number;
  delayMs?: (attempt: number) => number;
};

export type ActivityRealtimeController = {
  start: () => void;
  dispose: () => void;
};

export function createActivityRealtimeController(
  options: ActivityRealtimeControllerOptions,
): ActivityRealtimeController {
  const maxRetries = options.maxRetries ?? ACTIVITY_REALTIME_MAX_RETRIES;
  const delayMs = options.delayMs ?? activityReconnectDelayMs;
  const setTimer =
    options.setTimeoutFn ?? ((callback, ms) => setTimeout(callback, ms));
  const clearTimer =
    options.clearTimeoutFn ??
    ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));

  let disposed = false;
  let channel: ActivityChannel | null = null;
  let retryHandle: TimerHandle | null = null;
  let attempt = 0;

  function scheduleRetry() {
    if (disposed || retryHandle !== null) return;
    if (channel) {
      channel.remove();
      channel = null;
    }
    if (attempt >= maxRetries) {
      options.onState("unavailable");
      return;
    }
    const wait = delayMs(attempt);
    attempt += 1;
    options.onState("reconnecting");
    retryHandle = setTimer(() => {
      retryHandle = null;
      open();
    }, wait);
  }

  function open() {
    if (disposed) return;
    channel = options.createChannel(options.channelName, options.target);
    channel.subscribe((status) => {
      if (disposed) return;
      if (status === "SUBSCRIBED") {
        attempt = 0;
        options.onState("connected");
        return;
      }
      scheduleRetry();
    });
  }

  return {
    start() {
      if (disposed) return;
      options.onState("connecting");
      open();
    },
    dispose() {
      disposed = true;
      if (retryHandle !== null) {
        clearTimer(retryHandle);
        retryHandle = null;
      }
      if (channel) {
        channel.remove();
        channel = null;
      }
    },
  };
}
