"use client";

import { useEffect, useState } from "react";
import { Clock, Truck } from "lucide-react";
import { deliveryFeeLabel } from "@/lib/business";

type DeliverySlot = {
  id: string;
  slotCode: string;
  label: string;
  startTime: string;
  endTime: string;
};

type DeliveryInfoProps = {
  tone?: "default" | "inverse";
  showFee?: boolean;
  className?: string;
};

let cachedSlots: { data: DeliverySlot[]; expiresAt: number } | null = null;
let pendingSlotsRequest: Promise<DeliverySlot[]> | null = null;

async function fetchDeliverySlots(): Promise<DeliverySlot[]> {
  if (cachedSlots && cachedSlots.expiresAt > Date.now()) return cachedSlots.data;
  if (pendingSlotsRequest) return pendingSlotsRequest;
  pendingSlotsRequest = (async () => {
    const response = await fetch("/api/delivery-slots", { cache: "no-store" });
    if (!response.ok) throw new Error("Delivery configuration unavailable");
    const payload = (await response.json()) as {
      success: boolean;
      data?: { slots?: DeliverySlot[] };
    };
    if (!payload.success || !payload.data) throw new Error("Delivery configuration unavailable");
    const data = payload.data.slots ?? [];
    cachedSlots = { data, expiresAt: Date.now() + 60_000 };
    return data;
  })();
  try {
    return await pendingSlotsRequest;
  } finally {
    pendingSlotsRequest = null;
  }
}

function formatTime(value: string): string {
  const [hourText, minuteText] = value.split(":");
  const hour = Number(hourText);
  const suffix = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;
  return minuteText === "00"
    ? `${displayHour} ${suffix}`
    : `${displayHour}:${minuteText} ${suffix}`;
}

export function DeliveryInfo({
  tone = "default",
  showFee = true,
  className = "",
}: DeliveryInfoProps) {
  const [slots, setSlots] = useState<DeliverySlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const inverse = tone === "inverse";
  const text = inverse ? "text-white" : "text-[#141923]";
  const muted = inverse ? "text-white/75" : "text-[#4D596B]";
  const iconTone = inverse ? "text-[#BAE6FD]" : "text-[#0284C7]";
  const box = inverse
    ? "border-white/15 bg-white/5"
    : "border-[#BAE6FD] bg-[#F0F9FF]";

  useEffect(() => {
    let cancelled = false;

    async function loadSlots() {
      try {
        const data = await fetchDeliverySlots();
        if (!cancelled) {
          setSlots(data);
          setUnavailable(false);
        }
      } catch {
        if (!cancelled) setUnavailable(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadSlots();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className={`rounded-xl border px-3 py-2.5 text-xs ${box} ${className}`}>
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 ${text}`}>
        {showFee ? (
          <span className="inline-flex items-center gap-1 font-semibold"><Truck className={`h-4 w-4 ${iconTone}`} aria-hidden="true" />Delivery fee: {deliveryFeeLabel()}</span>
        ) : null}
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Clock className={`h-4 w-4 shrink-0 ${iconTone}`} aria-hidden="true" />
          Delivery slots
        </span>
        {loading ? (
          <span className={muted} role="status">Loading…</span>
        ) : unavailable ? (
          <span className={muted} role="status">Temporarily unavailable</span>
        ) : slots.length === 0 ? (
          <span className={muted} role="status">No active slots</span>
        ) : (
          slots.map((slot) => (
            <span key={slot.id} className={`rounded-lg px-2 py-1 font-medium tabular-nums ${inverse ? "bg-white/10" : "bg-white"}`}>
              {slot.label}: {formatTime(slot.startTime)}–{formatTime(slot.endTime)}
            </span>
          ))
        )}
      </div>
      <p className={`mt-1.5 ${muted}`}>Confirmed during checkout · IST</p>
    </div>
  );
}
