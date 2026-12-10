"use client";

import { useActionState } from "react";
import { Clock3 } from "lucide-react";
import { saveDeliverySlotAction, type DeliverySlotMutationState } from "./actions";
import { StatusBadge } from "@/app/admin/_components/AdminPage";
import {
  adminHintClass,
  adminInputClass,
  CheckboxField,
  Field,
  FormStatus,
  SubmitButton,
} from "@/app/admin/_components/AdminForm";

const initial: DeliverySlotMutationState = { success: false, message: "" };

type Row = {
  id: string;
  slot_code: string;
  label: string;
  start_time: string;
  end_time: string;
  order_cutoff_time: string;
  cancellation_deadline_time: string;
  is_active: boolean;
};

function timeValue(value: string) {
  return value.slice(0, 5);
}

function formatTime(value: string) {
  const parts = value.slice(0, 5).split(":");
  const h = Number(parts[0] ?? "0");
  const m = Number(parts[1] ?? "0");
  const date = new Date();
  date.setHours(h, m, 0, 0);
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).format(date);
}

export function DeliverySlotForm({ row }: { row: Row }) {
  const [state, action] = useActionState(saveDeliverySlotAction, initial);

  return (
    <form action={action} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.02]">
      <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <Clock3 aria-hidden="true" size={16} />
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{row.slot_code}</p>
              <h3 className="text-base font-semibold text-slate-950">{row.label}</h3>
            </div>
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-500">
            Window {formatTime(row.start_time)}–{formatTime(row.end_time)} · Order cutoff {formatTime(row.order_cutoff_time)} · Cancellation cutoff {formatTime(row.cancellation_deadline_time)}
          </p>
        </div>
        <StatusBadge active={row.is_active} />
      </div>

      <input type="hidden" name="id" value={row.id} />

      <div className="grid gap-4">
        <Field label="Slot label" hint="Customer-facing label shown in checkout and account flows.">
          <input className={adminInputClass} name="label" defaultValue={row.label} required maxLength={50} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Window start (Asia/Kolkata)">
            <input className={adminInputClass} type="time" name="start_time" defaultValue={timeValue(row.start_time)} required />
          </Field>
          <Field label="Window end (Asia/Kolkata)">
            <input className={adminInputClass} type="time" name="end_time" defaultValue={timeValue(row.end_time)} required />
          </Field>
          <Field label="Order cutoff (Asia/Kolkata)">
            <input className={adminInputClass} type="time" name="order_cutoff_time" defaultValue={timeValue(row.order_cutoff_time)} required />
          </Field>
          <Field label="Cancellation deadline (Asia/Kolkata)">
            <input className={adminInputClass} type="time" name="cancellation_deadline_time" defaultValue={timeValue(row.cancellation_deadline_time)} required />
          </Field>
        </div>

        <div className="rounded-xl border border-amber-100 bg-amber-50/70 px-3 py-2.5">
          <p className={adminHintClass}>
            <span className="font-semibold text-amber-900">Impact:</span> changes apply to future validation for this slot ID. Existing orders and subscriptions keep their stored slot snapshot/ID.
          </p>
        </div>

        <CheckboxField
          name="is_active"
          defaultChecked={row.is_active}
          label="Slot is active and customer-visible"
          hint="Inactive slots are hidden from new selections. The system must keep at least one active slot."
        />

        <FormStatus state={state} />

        <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-5 text-slate-500">Saved through the audited Primary Admin RPC. No direct table writes.</p>
          <SubmitButton idleLabel="Save delivery slot" pendingLabel="Saving..." />
        </div>
      </div>
    </form>
  );
}
