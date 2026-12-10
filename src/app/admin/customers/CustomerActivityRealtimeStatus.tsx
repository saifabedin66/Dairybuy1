"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";

type LiveState = "connecting" | "connected" | "reconnecting" | "unavailable";

export function CustomerActivityRealtimeStatus() {
  const router = useRouter();
  const [state, setState] = useState<LiveState>(() =>
    isSupabaseConfigured() ? "connecting" : "unavailable",
  );

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setState("unavailable");
      return;
    }

    let refreshPending = false;
    let refreshTimer: ReturnType<typeof window.setTimeout> | null = null;
    let disposed = false;

    const channel = supabase
      .channel("admin-customer-activity-live")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "customer_activity_events",
        },
        () => {
          if (disposed || refreshPending) return;
          refreshPending = true;
          router.refresh();
          refreshTimer = window.setTimeout(() => {
            refreshPending = false;
            refreshTimer = null;
          }, 750);
        },
      )
      .subscribe((status) => {
        if (disposed) return;
        if (status === "SUBSCRIBED") {
          setState("connected");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setState("reconnecting");
        } else if (status === "CLOSED") {
          setState("unavailable");
        }
      });

    return () => {
      disposed = true;
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      void supabase.removeChannel(channel);
    };
  }, [router]);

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
