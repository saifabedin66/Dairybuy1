import { describe, expect, it } from "vitest";
import {
  ACTIVITY_REALTIME_MAX_RETRIES,
  activityChannelName,
  activityReconnectDelayMs,
  activityRealtimeTarget,
  createActivityRealtimeController,
  type ActivityChannel,
  type ActivityLiveState,
  type ActivityRealtimeStatus,
} from "./activity-subscription";

type FakeChannel = ActivityChannel & {
  emit: (status: ActivityRealtimeStatus) => void;
  removed: boolean;
};

type FakeTimer = {
  callback: () => void;
  ms: number;
  cleared: boolean;
};

function setup(options?: {
  maxRetries?: number;
  delayMs?: (attempt: number) => number;
}) {
  const channels: FakeChannel[] = [];
  const timers: FakeTimer[] = [];
  const states: ActivityLiveState[] = [];

  const controller = createActivityRealtimeController({
    channelName: "test-channel",
    target: activityRealtimeTarget("user-1"),
    createChannel: (name) => {
      expect(name).toBe("test-channel");
      let callback: ((status: ActivityRealtimeStatus) => void) | null = null;
      const channel: FakeChannel = {
        removed: false,
        subscribe: (onStatus) => {
          callback = onStatus;
        },
        remove: () => {
          channel.removed = true;
        },
        emit: (status) => callback?.(status),
      };
      channels.push(channel);
      return channel;
    },
    onState: (state) => states.push(state),
    setTimeoutFn: (callback, ms) => {
      const timer: FakeTimer = { callback, ms, cleared: false };
      timers.push(timer);
      return timer;
    },
    clearTimeoutFn: (handle) => {
      (handle as FakeTimer).cleared = true;
    },
    ...(options?.maxRetries === undefined ? {} : { maxRetries: options.maxRetries }),
    ...(options?.delayMs === undefined ? {} : { delayMs: options.delayMs }),
  });

  return { controller, channels, timers, states };
}

describe("activityChannelName", () => {
  it("returns the shared channel when no user filter is given", () => {
    expect(activityChannelName()).toBe("admin-customer-activity-live");
  });

  it("scopes the channel per customer for the detail page", () => {
    expect(activityChannelName("abc-123")).toBe(
      "admin-customer-activity-abc-123",
    );
  });
});

describe("activityRealtimeTarget", () => {
  it("subscribes to inserts on the activity table without a filter by default", () => {
    expect(activityRealtimeTarget()).toEqual({
      event: "INSERT",
      schema: "public",
      table: "customer_activity_events",
    });
  });

  it("filters by user_id when scoped to a customer", () => {
    expect(activityRealtimeTarget("user-1")).toEqual({
      event: "INSERT",
      schema: "public",
      table: "customer_activity_events",
      filter: "user_id=eq.user-1",
    });
  });
});

describe("activityReconnectDelayMs", () => {
  it("grows exponentially and caps at 30 seconds", () => {
    expect(activityReconnectDelayMs(0)).toBe(1000);
    expect(activityReconnectDelayMs(1)).toBe(2000);
    expect(activityReconnectDelayMs(3)).toBe(8000);
    expect(activityReconnectDelayMs(10)).toBe(30_000);
    expect(activityReconnectDelayMs(-1)).toBe(1000);
  });
});

describe("createActivityRealtimeController", () => {
  it("reports connecting then connected on subscribe", () => {
    const { controller, channels, states } = setup();
    controller.start();

    expect(states).toEqual(["connecting"]);
    expect(channels).toHaveLength(1);

    channels[0]!.emit("SUBSCRIBED");
    expect(states).toEqual(["connecting", "connected"]);
  });

  it("resubscribes with backoff after a channel error", () => {
    const { controller, channels, timers, states } = setup({
      maxRetries: 2,
      delayMs: (attempt) => (attempt + 1) * 100,
    });
    controller.start();
    channels[0]!.emit("CHANNEL_ERROR");

    expect(channels[0]!.removed).toBe(true);
    expect(states).toEqual(["connecting", "reconnecting"]);
    expect(timers).toHaveLength(1);
    expect(timers[0]!.ms).toBe(100);

    timers[0]!.callback();
    expect(channels).toHaveLength(2);

    channels[1]!.emit("SUBSCRIBED");
    expect(states).toEqual(["connecting", "reconnecting", "connected"]);
  });

  it("resets the backoff after a successful resubscribe", () => {
    const { controller, channels, timers } = setup({
      delayMs: (attempt) => (attempt + 1) * 100,
    });
    controller.start();
    channels[0]!.emit("CHANNEL_ERROR");
    timers[0]!.callback();
    channels[1]!.emit("SUBSCRIBED");

    channels[1]!.emit("TIMED_OUT");
    expect(timers[1]!.ms).toBe(100);
  });

  it("only schedules one retry for repeated error statuses", () => {
    const { controller, channels, timers } = setup();
    controller.start();
    channels[0]!.emit("CHANNEL_ERROR");
    channels[0]!.emit("CLOSED");

    expect(timers).toHaveLength(1);
  });

  it("stops after the retry budget and reports unavailable", () => {
    const { controller, channels, timers, states } = setup({
      maxRetries: 1,
      delayMs: () => 10,
    });
    controller.start();
    channels[0]!.emit("CHANNEL_ERROR");
    timers[0]!.callback();
    channels[1]!.emit("CHANNEL_ERROR");

    expect(states).toEqual(["connecting", "reconnecting", "unavailable"]);
    expect(timers).toHaveLength(1);
  });

  it("defaults to the realtime retry budget", () => {
    const { controller, channels, timers, states } = setup({
      delayMs: () => 10,
    });
    controller.start();
    channels[0]!.emit("CHANNEL_ERROR");

    for (let i = 0; i < ACTIVITY_REALTIME_MAX_RETRIES; i += 1) {
      timers[i]!.callback();
      if (i < ACTIVITY_REALTIME_MAX_RETRIES - 1) {
        channels[i + 1]!.emit("CHANNEL_ERROR");
      }
    }
    channels[ACTIVITY_REALTIME_MAX_RETRIES]!.emit("CHANNEL_ERROR");

    expect(states.at(-1)).toBe("unavailable");
  });

  it("disposes without resubscribing or emitting further states", () => {
    const { controller, channels, timers, states } = setup();
    controller.start();
    channels[0]!.emit("CHANNEL_ERROR");
    controller.dispose();

    expect(channels[0]!.removed).toBe(true);
    expect(timers[0]!.cleared).toBe(true);
    timers[0]!.callback();

    expect(channels).toHaveLength(1);
    expect(states).toEqual(["connecting", "reconnecting"]);
  });
});
