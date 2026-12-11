"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  activityChannelName,
  activityRealtimeTarget,
  createActivityRealtimeController,
  type ActivityLiveState,
  type ActivityRealtimeStatus,
} from "@/lib/realtime/activity-subscription";

type Props = { userId?: string };

export function CustomerActivityRealtimeStatus({ userId }: Props) {
  const router = useRouter();
  const [state, setState] = useState<ActivityLiveState>(() =>
    isSupabaseConfigured() ? "connecting" : "unavailable",
  );

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let refreshPending = false;
    let refreshTimer: number | null = null;

    const handleInsert = () => {
      if (refreshPending) return;
      refreshPending = true;
      router.refresh();
      refreshTimer = window.setTimeout(() => {
        refreshPending = false;
        refreshTimer = null;
      }, 750);
    };

    const channelName = activityChannelName(userId);
    const target = activityRealtimeTarget(userId);

    const controller = createActivityRealtimeController({
      channelName,
      target,
      createChannel: (name, changeTarget) => {
        const channel = supabase
          .channel(name)
          .on("postgres_changes", changeTarget, handleInsert);
        return {
          subscribe: (onStatus) =>
            channel.subscribe((status) =>
              onStatus(status as ActivityRealtimeStatus),
            ),
          remove: () => {
            void supabase.removeChannel(channel);
          },
        };
      },
      onState: setState,
    });

    controller.start();

    return () => {
      controller.dispose();
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
    };
  }, [router, userId]);

  const label =
    state === "connected"
      ? "Live updates connected"
      : state === "connecting"
        ? "Connecting to live updates…"
        : state === "reconnecting"
          ? "Reconnecting to live updates…"
          : "Live updates unavailable — refresh to check again";

  const dotClass =
    state === "connected"
      ? "bg-emerald-500"
      : state === "reconnecting" || state === "unavailable"
        ? "bg-amber-500"
        : "bg-slate-400";

  return (
    <p className="mt-1 inline-flex items-center gap-2 text-xs text-[#64748B]" role="status" aria-live="polite">
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dotClass}`} />
      {label}
    </p>
  );
}
