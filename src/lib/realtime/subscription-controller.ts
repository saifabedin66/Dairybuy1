export type RealtimeStatus =
  | "SUBSCRIBED"
  | "CHANNEL_ERROR"
  | "TIMED_OUT"
  | "CLOSED";

export type LiveState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "unavailable";

export type RealtimeTarget = {
  event: "INSERT" | "UPDATE" | "DELETE" | "*";
  schema: string;
  table: string;
  filter?: string;
};

export type RealtimeChannel = {
  subscribe: (onStatus: (status: RealtimeStatus) => void) => unknown;
  remove: () => void;
};

type TimerHandle = unknown;

export const REALTIME_MAX_RETRIES = 5;

export function reconnectDelayMs(attempt: number): number {
  const safeAttempt = Math.max(0, Math.min(Math.floor(attempt), 8));
  return Math.min(1000 * 2 ** safeAttempt, 30_000);
}

export type RealtimeControllerOptions = {
  channelName: string;
  target: RealtimeTarget;
  createChannel: (name: string, target: RealtimeTarget) => RealtimeChannel;
  onState: (state: LiveState) => void;
  setTimeoutFn?: (callback: () => void, ms: number) => TimerHandle;
  clearTimeoutFn?: (handle: TimerHandle) => void;
  maxRetries?: number;
  delayMs?: (attempt: number) => number;
};

export type RealtimeController = {
  start: () => void;
  dispose: () => void;
};

export function createRealtimeController(
  options: RealtimeControllerOptions,
): RealtimeController {
  const maxRetries = options.maxRetries ?? REALTIME_MAX_RETRIES;
  const delayMs = options.delayMs ?? reconnectDelayMs;
  const setTimer =
    options.setTimeoutFn ?? ((callback, ms) => setTimeout(callback, ms));
  const clearTimer =
    options.clearTimeoutFn ??
    ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));

  let disposed = false;
  let channel: RealtimeChannel | null = null;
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
