"use client";
import { useActionState } from "react";
import { saveDeliverySlotAction, type DeliverySlotMutationState } from "./actions";
const initial: DeliverySlotMutationState = { success: false, message: "" };
const input = "min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
const label = "grid gap-1 text-xs font-semibold text-slate-600";
function Status({ state }: { state: DeliverySlotMutationState }) {
 return state.message ? <p role="status" className={state.success ? "text-xs text-emerald-700" : "text-xs text-rose-700"}>{state.message}</p> : null;
}
type Row = { id: string; slot_code: string; label: string; start_time: string; end_time: string; order_cutoff_time: string; cancellation_deadline_time: string; is_active: boolean };
function timeValue(value: string) { return value.slice(0, 5); }
export function DeliverySlotForm({ row }: { row: Row }) {
 const [state, action] = useActionState(saveDeliverySlotAction, initial);
 return <form action={action} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
  <div className="flex items-start justify-between gap-3">
   <div>
    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{row.slot_code}</p>
    <h2 className="mt-1 font-semibold text-slate-950">{row.label}</h2>
   </div>
   <span className={row.is_active ? "rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800" : "rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600"}>{row.is_active ? "Active" : "Inactive"}</span>
  </div>
  <input type="hidden" name="id" value={row.id} />
  <label className={label}>Slot label<input className={input} name="label" defaultValue={row.label} required maxLength={50} /></label>
  <div className="grid gap-3 sm:grid-cols-2">
   <label className={label}>Window start (Asia/Kolkata)<input className={input} type="time" name="start_time" defaultValue={timeValue(row.start_time)} required /></label>
   <label className={label}>Window end (Asia/Kolkata)<input className={input} type="time" name="end_time" defaultValue={timeValue(row.end_time)} required /></label>
   <label className={label}>Order cutoff (Asia/Kolkata)<input className={input} type="time" name="order_cutoff_time" defaultValue={timeValue(row.order_cutoff_time)} required /></label>
   <label className={label}>Cancellation deadline (Asia/Kolkata)<input className={input} type="time" name="cancellation_deadline_time" defaultValue={timeValue(row.cancellation_deadline_time)} required /></label>
  </div>
  <p className="text-xs leading-5 text-slate-500">Changes affect future order/subscription validation. Existing orders and subscriptions keep their stored slot snapshot/ID and are not rewritten.</p>
  <label className="flex items-center gap-2 text-sm font-medium text-slate-700"><input type="checkbox" name="is_active" defaultChecked={row.is_active} />Slot is active and customer-visible</label>
  <Status state={state} />
  <button type="submit" className="min-h-10 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800">Save delivery slot</button>
 </form>;
}
