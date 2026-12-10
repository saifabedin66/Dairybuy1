import { Container } from "@/components/brand/Container";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { DeliverySlotForm } from "./DeliverySlotForm";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminDeliverySlotsPage() {
 const { supabase } = await requireAdmin();
 const { data, error } = await supabase
  .from("delivery_slots")
  .select("id,slot_code,label,start_time,end_time,order_cutoff_time,cancellation_deadline_time,is_active")
  .order("start_time", { ascending: true });
 if (error) {
  console.error("[admin/delivery-slots] query failed", { code: error.code });
  throw new Error("Unable to load delivery-slot configuration.");
 }
 const slots = data ?? [];
 return <main className="min-h-[70vh] bg-slate-50 py-8"><Container className="max-w-7xl">
  <header className="mb-7">
   <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-700">Dairybuy · Primary Admin</p>
   <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Delivery slots &amp; cutoffs</h1>
   <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Configure active delivery windows, order cutoffs, and cancellation deadlines. Times are interpreted in Asia/Kolkata. Existing orders and subscriptions keep their stored slot reference/snapshot.</p>
  </header>
  <section className="mb-7 grid grid-cols-2 gap-3 sm:grid-cols-3">
   <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Configured slots</p><p className="mt-1 text-2xl font-bold tabular-nums text-slate-950">{slots.length}</p></div>
   <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Active slots</p><p className="mt-1 text-2xl font-bold tabular-nums text-slate-950">{slots.filter((slot) => slot.is_active).length}</p></div>
   <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-4 sm:col-span-1"><p className="text-xs text-slate-500">Policy</p><p className="mt-1 text-sm font-semibold text-slate-950">Asia/Kolkata</p></div>
  </section>
  <section className="grid gap-4 xl:grid-cols-2">{slots.map((row) => <DeliverySlotForm key={row.id} row={row} />)}</section>
 </Container></main>;
}
