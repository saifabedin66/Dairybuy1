"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  createOrderRealtimeController,
  orderChannelName,
  orderRealtimeTarget,
  type OrderLiveState,
  type OrderRealtimeStatus,
  type OrderRealtimeScope,
} from "@/lib/realtime/order-subscription";

type Props = {
  scope: OrderRealtimeScope;
  orderId?: string;
};

export function OrderLiveStatus({ scope, orderId }: Props) {
  const router = useRouter();
  const [state, setState] = useState<OrderLiveState>(() =>
    isSupabaseConfigured() ? "connecting" : "unavailable",
  );

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let refreshPending = false;
    let refreshTimer: number | null = null;

    const handleChange = () => {
      if (refreshPending) return;
      refreshPending = true;
      router.refresh();
      refreshTimer = window.setTimeout(() => {
        refreshPending = false;
        refreshTimer = null;
      }, 750);
    };

    const channelName = orderChannelName(scope, orderId);
    const target = orderRealtimeTarget(orderId);

    const controller = createOrderRealtimeController({
      channelName,
      target,
      createChannel: (name, changeTarget) => {
        const channel = supabase
          .channel(name)
          .on("postgres_changes", changeTarget, handleChange);
        return {
          subscribe: (onStatus) =>
            channel.subscribe((status) =>
              onStatus(status as OrderRealtimeStatus),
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
  }, [orderId, router, scope]);

  const label =
    state === "connected"
      ? "Live order updates connected"
      : state === "connecting"
        ? "Connecting to live order updates…"
        : state === "reconnecting"
          ? "Reconnecting to live order updates…"
          : "Live order updates unavailable — refresh to check again";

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
