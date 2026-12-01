"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

function formatTime(value: string): string {
  const [hourText, minuteText] = value.split(":");
  const hour = Number(hourText);
  const suffix = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;
  return minuteText === "00" ? displayHour + " " + suffix : displayHour + ":" + minuteText + " " + suffix;
}

export function CancelOrderButton({
  orderId,
  cancellationDeadlineTime,
}: {
  orderId: string;
  cancellationDeadlineTime?: string | undefined;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState(false);

  async function cancelOrder() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/orders/" + encodeURIComponent(orderId) + "/cancel", {
        method: "POST",
        cache: "no-store",
      });
      const payload: unknown = await response.json();
      const data = typeof payload === "object" && payload !== null ? payload as Record<string, unknown> : {};
      if (!response.ok || data["success"] !== true) {
        throw new Error(typeof data["error"] === "string" ? data["error"] : "Unable to cancel this order.");
      }
      setMessage("Order cancelled successfully.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to cancel this order.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          {cancellationDeadlineTime ? (
            <p className="mb-1 w-full text-xs text-[#4D596B]">
              Cancellation deadline: {formatTime(cancellationDeadlineTime)} IST
            </p>
          ) : null}
          <button type="button" onClick={cancelOrder} disabled={busy}
        className="min-h-11 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] px-4 py-2 text-sm font-semibold text-[#9D174D] transition-colors hover:bg-[#FBCFE8]/50 disabled:opacity-50"
      >
        {busy ? "Cancelling…" : "Confirm cancellation"}
          </button>
          <button type="button" onClick={() => setConfirming(false)} disabled={busy} className="min-h-11 rounded-xl border border-[#E2E8F0] px-4 py-2 text-sm font-semibold text-[#4D596B] disabled:opacity-50">Keep order</button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="min-h-11 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] px-4 py-2 text-sm font-semibold text-[#9D174D] transition-colors hover:bg-[#FBCFE8]/50">Cancel order</button>
      )}
      {message ? (
        <p className="mt-2 text-xs text-[#4D596B]" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}