"use client";

import { useActionState } from "react";
import { transitionOrderAction, type TransitionOrderState } from "./actions";
import { getNextOrderStatus } from "@/lib/services/order-fulfillment";

const INITIAL_STATE: TransitionOrderState = { success: false, message: "" };

function label(status: string) {
  return status.replaceAll("_", " ");
}

export function OrderStatusActions({
  orderId,
  currentStatus,
}: {
  orderId: string;
  currentStatus: string;
}) {
  const nextStatus = getNextOrderStatus(currentStatus);
  const [state, formAction, pending] = useActionState(
    transitionOrderAction,
    INITIAL_STATE,
  );

  if (!nextStatus) {
    return (
      <section className="mt-4 rounded-2xl border border-[#E2E8F0] bg-white p-5">
        <h2 className="font-bold text-[#141923]">Fulfillment action</h2>
        <p className="mt-2 text-sm text-[#4D596B]">
          {currentStatus === "delivered"
            ? "This order has completed fulfillment. COD collection is handled separately."
            : "No fulfillment action is available for this order status."}
        </p>
      </section>
    );
  }

  const requiresConfirmation =
    nextStatus === "out_for_delivery" || nextStatus === "delivered";

  return (
    <section className="mt-4 rounded-2xl border border-[#E2E8F0] bg-white p-5">
      <h2 className="font-bold text-[#141923]">Fulfillment action</h2>
      <p className="mt-2 text-sm text-[#4D596B]">
        Next permitted step:{" "}
        <span className="font-semibold capitalize text-[#141923]">
          {label(nextStatus)}
        </span>
      </p>
      <form
        action={formAction}
        className="mt-4 grid gap-3"
        onSubmit={(event) => {
          if (
            requiresConfirmation &&
            !window.confirm(
              `Confirm moving this order to ${label(nextStatus)}?`,
            )
          ) {
            event.preventDefault();
          }
        }}
      >
        <input type="hidden" name="orderId" value={orderId} />
        <input type="hidden" name="currentStatus" value={currentStatus} />
        <label className="grid gap-1 text-xs font-semibold text-[#141923]">
          Internal note (optional, max 500 characters)
          <textarea
            name="note"
            maxLength={500}
            rows={2}
            placeholder="Add an operational note"
            className="min-h-20 rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm font-normal"
          />
        </label>
        <div>
          <button
            type="submit"
            disabled={pending}
            className="min-h-11 rounded-xl bg-[#0284C7] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0369A1] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pending ? "Updating…" : `Move to ${label(nextStatus)}`}
          </button>
        </div>
        <p
          aria-live="polite"
          role={state.message ? "status" : undefined}
          className={
            state.message
              ? `text-sm ${state.success ? "text-[#0F5132]" : "text-[#9D174D]"}`
              : "sr-only"
          }
        >
          {state.message}
        </p>
        <p className="text-xs text-[#4D596B]">
          The server rechecks your role and the current order state. Payment remains COD-pending; this action does not collect or mark cash as paid.
        </p>
      </form>
    </section>
  );
}
