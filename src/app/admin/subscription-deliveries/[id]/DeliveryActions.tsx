"use client";

import { useActionState } from "react";
import { getAvailableAdminSubscriptionDeliveryActions } from "@/lib/services/admin-subscription-deliveries";
import {
  adminSubscriptionDeliveryAction,
  type AdminSubscriptionDeliveryActionState,
} from "./actions";

const INITIAL_STATE: AdminSubscriptionDeliveryActionState = {
  success: false,
  message: "",
};

export function DeliveryActions({
  deliveryId,
  status,
}: {
  deliveryId: string;
  status: string;
}) {
  const available = getAvailableAdminSubscriptionDeliveryActions(status);
  const [state, formAction, pending] = useActionState(
    adminSubscriptionDeliveryAction,
    INITIAL_STATE,
  );

  if (available.length === 0) {
    return (
      <section className="mt-4 rounded-2xl border border-[#E2E8F0] bg-white p-5">
        <h2 className="font-bold text-[#141923]">Delivery actions</h2>
        <p className="mt-2 text-sm text-[#4D596B]">
          This delivery is in a terminal state. No further fulfillment action is available.
        </p>
        {state.message ? (
          <p
            aria-live="polite"
            role="status"
            className={"mt-4 text-sm " + (state.success ? "text-[#166534]" : "text-[#9D174D]")}
          >
            {state.message}
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <section className="mt-4 rounded-2xl border border-[#E2E8F0] bg-white p-5">
      <h2 className="font-bold text-[#141923]">Delivery actions</h2>
      <p className="mt-2 text-sm text-[#4D596B]">
        Every action is re-authorized by the server and revalidated by the database RPC.
      </p>

      {available.includes("dispatch") ? (
        <form
          action={formAction}
          className="mt-4"
          onSubmit={(event) => {
            if (!window.confirm("Dispatch this subscription delivery now?")) {
              event.preventDefault();
            }
          }}
        >
          <input type="hidden" name="deliveryId" value={deliveryId} />
          <input type="hidden" name="action" value="dispatch" />
          <button
            type="submit"
            disabled={pending}
            className="min-h-11 rounded-xl bg-[#0284C7] px-5 text-sm font-semibold text-white hover:bg-[#0369A1] disabled:opacity-60"
          >
            {pending ? "Updating…" : "Dispatch delivery"}
          </button>
          <p className="mt-2 text-xs text-[#64748B]">
            The Primary Admin is assigned to this delivery before dispatch. No separate delivery-agent account or login is used.
          </p>
        </form>
      ) : null}

      {available.includes("complete") ? (
        <form
          action={formAction}
          className="mt-4"
          onSubmit={(event) => {
            if (!window.confirm("Confirm that this subscription delivery was delivered?")) {
              event.preventDefault();
            }
          }}
        >
          <input type="hidden" name="deliveryId" value={deliveryId} />
          <input type="hidden" name="action" value="complete" />
          <button
            type="submit"
            disabled={pending}
            className="min-h-11 rounded-xl bg-[#15803D] px-5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-60"
          >
            {pending ? "Updating…" : "Mark delivered"}
          </button>
          <p className="mt-2 text-xs text-[#64748B]">
            Completion is an operational delivery confirmation. COD cash collection remains a separate financial event.
          </p>
        </form>
      ) : null}

      {available.includes("fail") ? (
        <form action={formAction} className="mt-5 grid gap-3 border-t border-[#E2E8F0] pt-4">
          <input type="hidden" name="deliveryId" value={deliveryId} />
          <input type="hidden" name="action" value="fail" />
          <label className="grid gap-1 text-xs font-semibold text-[#141923]">
            Failure reason (required, max 500 characters)
            <textarea
              name="reason"
              required
              maxLength={500}
              rows={2}
              placeholder="For example: customer unavailable or access issue"
              className="min-h-20 rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm font-normal"
            />
          </label>
          <div>
            <button
              type="submit"
              disabled={pending}
              className="min-h-11 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] px-5 text-sm font-semibold text-[#9D174D] hover:bg-[#FCE7F3] disabled:opacity-60"
            >
              {pending ? "Updating…" : "Mark delivery failed"}
            </button>
          </div>
        </form>
      ) : null}

      <p
        aria-live="polite"
        role={state.message ? "status" : undefined}
        className={
          state.message
            ? "mt-4 text-sm " + (state.success ? "text-[#166534]" : "text-[#9D174D]")
            : "sr-only"
        }
      >
        {state.message}
      </p>
    </section>
  );
}
